import colorMap from './kyoshin-colormap.json';
import pointsJson from './kyoshin-points.json';
import { buildLookup, intensityToRgb, readFrame } from '../calc/kyoshin';
import type { ColorRow, KyoshinPoint, KyoshinReading } from '../calc/kyoshin';
export const KYOSHIN_POINTS = pointsJson as KyoshinPoint[];
export const KYOSHIN_TABLE = colorMap as ColorRow[];
export const kyoshinColor = (v: number) => intensityToRgb(v, KYOSHIN_TABLE);
const LOOKUP = buildLookup(colorMap as ColorRow[]);
const WORKER = 'https://kyoshin-proxy.nikonikosouta0713.workers.dev/?path=';
const BASE = '/data/map_img/RealTimeImg/jma_s';
const DELAY_SEC = 3;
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
    const r = await fetch(kmoniUrl('/webservice/server/pros/latest.json'), { cache: 'no-store' });
    const j = await r.json();
    const [d, t] = String(j.latest_time).split(' ');
    const ms = Date.parse(`${d.replaceAll('/', '-')}T${t}+09:00`);
    if (!Number.isFinite(ms)) return null;
    latestCache = { ms, at: now };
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

export function startKyoshin(h: KyoshinHandlers): () => void {
  let stopped = false;
  let timer: number | undefined;
  let failStreak = 0;
  const tick = async () => {
    const started = Date.now();
    // 基準は強震モニタの最新時刻。取れなければパソコンの時計
    const serverMs = await latestServerMs();
    const anchor = serverMs ?? started;
    const base = Math.floor((anchor - DELAY_SEC * 1000) / 1000) * 1000;
    let ok = false;
    const retries = failStreak >= BACKOFF_AFTER ? 0 : RETRY_BACK;
    for (let back = 0; back <= retries && !ok && !stopped; back++) {
      const t = base - back * 1000;
      const buf = await fetchBytes(frameUrl(t));
      if (!buf)
        continue;
      try {
        const img = await decodeGif(buf);
        const maxX = Math.max(...KYOSHIN_POINTS.map((p) => p.x + p.ox));
        const maxY = Math.max(...KYOSHIN_POINTS.map((p) => p.y + p.oy));
        if (img.width <= maxX || img.height <= maxY)
          continue;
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
