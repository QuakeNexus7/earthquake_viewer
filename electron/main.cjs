const { app, BrowserWindow, shell, ipcMain, net, session } = require('electron');
const path = require('path');
const fs = require('fs');

// 開発モードは値が '1' のときだけ。有無だけで判定すると配布版に環境変数が残った場合に
// localhost を読み込み、DevTools まで開いてしまう。
const isDev = process.env.VITE_DEV_SERVER === '1';
const DEV_ORIGIN = 'http://localhost:5173';
const APP_INDEX = path.join(__dirname, '../dist/index.html');

let mainWindow = null;

// IPC は自アプリのウィンドウからの呼び出しだけ許可する (Electron公式: event.senderFrame の検証)
function isTrustedSender(event) {
  if (!mainWindow || event.sender !== mainWindow.webContents) return false;
  try {
    const frameUrl = event.senderFrame ? event.senderFrame.url : '';
    if (isDev) return frameUrl.startsWith(DEV_ORIGIN);
    return frameUrl.startsWith('file://') && frameUrl.endsWith('/dist/index.html');
  } catch {
    return false;
  }
}

// 強震モニターの画像だけ取得を許可する(それ以外のURLは拒否)。
// 前方一致ではなく、URLを解析して protocol/host/path/拡張子まで検証する。
const KMONI_HOST = 'www.kmoni.bosai.go.jp';
const KMONI_PATH = '/data/map_img/RealTimeImg/jma_s/';
const KMONI_MAX_BYTES = 5 * 1024 * 1024;

function isKmoniUrl(raw) {
  if (typeof raw !== 'string') return false;
  try {
    const u = new URL(raw);
    return (u.protocol === 'http:' || u.protocol === 'https:') && u.host === KMONI_HOST &&
      u.pathname.startsWith(KMONI_PATH) && u.pathname.endsWith('.gif') && !u.search && !u.hash;
  } catch {
    return false;
  }
}

ipcMain.handle('kmoni:fetch', async (event, url) => {
  if (!isTrustedSender(event) || !isKmoniUrl(url)) {
    return { ok: false, status: 0, data: null };
  }
  const ac = new AbortController();
  const timer = setTimeout(() => ac.abort(), 5000);
  try {
    // 強震モニターの画像は端末にキャッシュとして残さない(複製・再配布をしない)
    const res = await net.fetch(url, { signal: ac.signal, cache: 'no-store', redirect: 'follow' });
    // リダイレクト先も強震モニタの画像URLであることを確認する
    if (!res.ok || !isKmoniUrl(res.url)) return { ok: false, status: res.status, data: null };
    const buf = await res.arrayBuffer();
    if (buf.byteLength > KMONI_MAX_BYTES) return { ok: false, status: 0, data: null };
    return { ok: true, status: res.status, data: new Uint8Array(buf) };
  } catch {
    return { ok: false, status: 0, data: null };
  } finally {
    clearTimeout(timer);
  }
});

function createWindow() {
  const win = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 800,
    minHeight: 600,
    backgroundColor: '#0b0f14',
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  });
  mainWindow = win;
  win.on('closed', () => { if (mainWindow === win) mainWindow = null; });

  // 外部リンクは https のみ標準ブラウザで開く。それ以外は開かない。
  win.webContents.setWindowOpenHandler(({ url }) => {
    try {
      if (new URL(url).protocol === 'https:') shell.openExternal(url);
    } catch { /* 不正なURLは開かない */ }
    return { action: 'deny' };
  });

  // 遷移は自アプリの画面だけに限定する(任意の file:// や外部ページへの遷移を許可しない)
  win.webContents.on('will-navigate', (event, url) => {
    let allowed = false;
    try {
      const u = new URL(url);
      if (isDev) allowed = u.origin === DEV_ORIGIN;
      else allowed = u.protocol === 'file:' && decodeURIComponent(u.pathname).endsWith('/dist/index.html');
    } catch { allowed = false; }
    if (allowed) return;
    event.preventDefault();
    try {
      if (new URL(url).protocol === 'https:') shell.openExternal(url);
    } catch { /* 不正なURLは開かない */ }
  });

  if (isDev) {
    win.loadURL(DEV_ORIGIN);
    win.webContents.openDevTools({ mode: 'detach' });
  } else {
    win.loadFile(APP_INDEX);
  }
}

app.whenReady().then(() => {
  // CSP: 自アプリのリソースと、強震モニタ画像・公開APIへの接続だけを許可する。
  // 開発モード (Vite dev サーバー) では掛けない。Vite が差し込むインラインの
  // preamble スクリプトや HMR を script-src 'self' がブロックし、起動できなくなるため。
  // index.html に meta で CSP を書くのも同じ理由で不可 (dev でも効いてしまう)。
  if (!isDev) session.defaultSession.webRequest.onHeadersReceived((details, callback) => {
    callback({
      responseHeaders: {
        ...details.responseHeaders,
        'Content-Security-Policy': [
          "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: http://www.kmoni.bosai.go.jp; media-src 'self' blob:; connect-src 'self' https://api.p2pquake.net wss://api.p2pquake.net https://ws-api.wolfx.jp wss://ws-api.wolfx.jp http://www.kmoni.bosai.go.jp; font-src 'self' data:; object-src 'none'; base-uri 'self'"
        ]
      }
    });
  });
  // 権限リクエストは既定で拒否する(画面キャプチャは desktopCapturer 経由で main が扱う)
  session.defaultSession.setPermissionRequestHandler((_wc, _permission, callback) => callback(false));

  createWindow();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
