import colorMap from './kyoshin-colormap.json';
import pointsJson from './kyoshin-points.json';
import { syncClock } from './clock';
import { fetchWithTimeout } from './fetchTimeout';
import { buildLookup, intensityToRgb, readFrame } from '../calc/kyoshin';
import type { ColorRow, KyoshinPoint, KyoshinReading } from '../calc/kyoshin';
export const KYOSHIN_POINTS = pointsJson as KyoshinPoint[];
export const KYOSHIN_TABLE = colorMap as ColorRow[];
export const kyoshinColor = (v: number) => intensityToRgb(v, KYOSHIN_TABLE);
const LOOKUP = buildLookup(colorMap as ColorRow[]);
const WORKER = 'https://quake-kmoni.quakenexus.workers.dev/?path=';
const BASE = '/data/map_img/RealTimeImg/jma_s';
// ---- 強震モニタの時刻の扱い（API-001 / CODE-022）----
// 2 つの定数は別の意味で、以前は DELAY_SEC のコメントと実装（+1秒）が食い違っていた。
//  FRAME_BACK_SEC   : latest_time（最新画像の時刻）の何秒前の画像を要求するか。画像がまだ置かれていない
//                     可能性を避けるための安全側のオフセット（実装値 3 秒）。
//  LATEST_LAG_MS    : latest_time は「実時間より少し遅れた時刻」であるとみなす補正量。
//                     補正時計 nowMs() を latest_time + LATEST_LAG_MS に合わせる（実装値 1 秒）。
// TODO(要実測): 本番環境での latest_time と実時間の差、および画像の実際の時刻は未実測
// （開発環境から NIED に到達できず検証できていない）。この 2 値は従来実装の値を維持しており、
// 実測で確認できるまで「正しい」とは主張しない。
// 画像の時刻はサーバーが返したものではなく「要求した時刻」を採用している（フレーム時刻＝要求時刻の推定）。
// そのため検知側は FRAME_TIME_UNCERTAINTY_MS だけ時刻が前後しうる前提で許容する（calc/shakeDetection.ts）。
const FRAME_BACK_SEC = 3;
const LATEST_LAG_MS = 1000;
export { FRAME_TIME_UNCERTAINTY_MS } from '../calc/shakeDetection';
const LATEST_TIMEOUT_MS = 5000;
const RETRY_BACK = 2;
const MIN_INTERVAL_MS = 1000;
const MAX_BACKOFF_MS = 60000;
const BACKOFF_AFTER = 3;
const p2 = (n: number) => String(n).padStart(2, '0');

// 接続先の振り分け: Electron / npm run dev / GitHub版(Worker)
function kmoniUrl(path: string): string {
  if (window.kmoni) return `http://www.kmoni.bosai.go.jp${path}`;
  if (import.meta.env.DEV) return `/kmoni${path}`;
  return WORKER + encodeURIComponent(path);
}

export function frameUrl(unixMs: number): string {
  const d = new Date(unixMs + 9 * 3600 * 1000);
  const date = `${d.getUTCFullYear()}${p2(d.getUTCMonth() + 1)}${p2(d.getUTCDate())}`;
  const time = `${date}${p2(d.getUTCHours())}${p2(d.getUTCMinutes())}${p2(d.getUTCSeconds())}`;
  return kmoniUrl(`${BASE}/${date}/${time}.jma_s.gif`);
}

// 強震モニタの最新時刻(latest_time)を取得する。取れなければ null
let latestCache: { ms: number; at: number } | null = null;
async function latestServerMs(): Promise<number | null> {
  const now = Date.now();
  if (latestCache && now - latestCache.at < 2000) {
    return latestCache.ms + (now - latestCache.at);
  }
  try {
    // 画像取得と同様に 5 秒でタイムアウトし、!ok は失敗扱い（CODE-007）
    const r = await fetchWithTimeout(kmoniUrl('/webservice/server/pros/latest.json'), LATEST_TIMEOUT_MS, { cache: 'no-store' });
    const j = await r.json();
    const [d, t] = String(j.latest_time).split(' ');
    const ms = Date.parse(`${d.replaceAll('/', '-')}T${t}+09:00`);
    if (!Number.isFinite(ms)) return null;
    latestCache = { ms, at: now };
    // latest_time は最新画像の時刻で実時間より遅れているとみなし、LATEST_LAG_MS を足して現在時刻とする（要実測。上記参照）
    syncClock(ms + LATEST_LAG_MS, Date.now());
    return ms;
  } catch {
    return null;
  }
}

async function fetchBytes(url: string): Promise<ArrayBuffer | null> {
  try {
    if (window.kmoni) {
      const r = await window.kmoni.fetchImage(url);
      return r.ok && r.data ? (r.data.buffer.slice(r.data.byteOffset, r.data.byteOffset + r.data.byteLength) as ArrayBuffer) : null;
    }
    const ac = new AbortController();
    const timer = window.setTimeout(() => ac.abort(), 5000);
    try {
      const res = await fetch(url, { signal: ac.signal });
      if (!res.ok)
        return null;
      const buf = await res.arrayBuffer();
      return buf.byteLength <= 5 * 1024 * 1024 ? buf : null;
    }
    finally {
      window.clearTimeout(timer);
    }
  }
  catch {
    return null;
  }
}

async function decodeGif(buf: ArrayBuffer) {
  const bmp = await createImageBitmap(new Blob([buf], { type: 'image/gif' }));
  if (bmp.width > 2000 || bmp.height > 2000 || bmp.width * bmp.height > 4000000) {
    bmp.close();
    throw new Error('image too large');
  }
  const cv = new OffscreenCanvas(bmp.width, bmp.height);
  const ctx = cv.getContext('2d', { willReadFrequently: true });
  if (!ctx)
    throw new Error('canvas');
  ctx.drawImage(bmp, 0, 0);
  const img = ctx.getImageData(0, 0, bmp.width, bmp.height);
  bmp.close();
  return img;
}

export interface KyoshinHandlers {
  onFrame: (readings: KyoshinReading[], frameTimeMs: number) => void;
  onFail: () => void;
  getIntervalMs?: () => number;
}

// テスト用に取得・デコードを差し替えられるようにする（本番は既定値）
export interface KyoshinDeps {
  latestServerMs: () => Promise<number | null>;
  fetchBytes: (url: string) => Promise<ArrayBuffer | null>;
  decode: (buf: ArrayBuffer) => Promise<{ data: Uint8ClampedArray; width: number; height: number }>;
}
const DEFAULT_DEPS: KyoshinDeps = { latestServerMs, fetchBytes, decode: decodeGif };
// 観測点の最大座標はモジュール初期化時に 1 回だけ計算する（CODE-023 / PERF-004）
const MAX_X = KYOSHIN_POINTS.reduce((m, p) => Math.max(m, p.x + p.ox), -Infinity);
const MAX_Y = KYOSHIN_POINTS.reduce((m, p) => Math.max(m, p.y + p.oy), -Infinity);

export function startKyoshin(h: KyoshinHandlers, deps: KyoshinDeps = DEFAULT_DEPS): () => void {
  let stopped = false;
  let timer: number | undefined;
  let failStreak = 0;
  const tick = async () => {
    const started = Date.now();
    // 基準は強震モニタの最新時刻。取れなければパソコンの時計
    const serverMs = await deps.latestServerMs();
    const anchor = serverMs ?? started;
    const base = Math.floor((anchor - FRAME_BACK_SEC * 1000) / 1000) * 1000;
    let ok = false;
    const retries = failStreak >= BACKOFF_AFTER ? 0 : RETRY_BACK;
    for (let back = 0; back <= retries && !ok && !stopped; back++) {
      const t = base - back * 1000;
      const buf = await deps.fetchBytes(frameUrl(t));
      if (!buf)
        continue;
      try {
        const img = await deps.decode(buf);
        if (img.width <= MAX_X || img.height <= MAX_Y)
          continue;
        // 停止後に in-flight だった取得が完了しても、フレームを配信しない（CODE-008）
        if (stopped)
          break;
        h.onFrame(readFrame(img.data, img.width, img.height, KYOSHIN_POINTS, LOOKUP), t);
        ok = true;
      }
      catch { }
    }
    if (ok)
      failStreak = 0;
    else if (!stopped) {
      failStreak += 1;
      h.onFail();
    }
    const interval = Math.max(h.getIntervalMs?.() ?? MIN_INTERVAL_MS, MIN_INTERVAL_MS);
    const wait = failStreak >= BACKOFF_AFTER
      ? Math.min(interval * 2 ** Math.min(failStreak - BACKOFF_AFTER + 1, 6), MAX_BACKOFF_MS)
      : interval;
    const delay = failStreak >= BACKOFF_AFTER ? wait : Math.max(wait - (Date.now() - started), 0);
    if (!stopped)
      timer = window.setTimeout(tick, delay);
  };
  void tick();
  return () => { stopped = true; window.clearTimeout(timer); };
}
