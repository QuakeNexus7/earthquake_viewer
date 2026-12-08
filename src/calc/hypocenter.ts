import { VP_KMPS } from './psWave';

// ===== 震源地決定 独自計算 v1.0.0 =====
// 観測点の揺れ検知時刻から、震源 (x, y, h) と発生時刻 t0 を反復で求める。
//   初期値: 到着順1〜3位の重心、h=10km、t0 = t_a - L_a / Vp'
//   反復: δ_i = t_i - (t0 + L_i/Vp')、c = 平均(δ_i)、t0 += c
//         方位(45度×8)ごとの観測点数の逆数で重み付けし、Δ = 0.9 * Σ(w u Vp' (δ - c)) / Σw
//   除外: 3回目以降、|δ_i - 中央値| > 1.0 秒の観測点
//   終了: |RMSの変化| < 0.01 または 50回

export const HYPO_MIN_STATIONS = 4;       // 未知数が (x, y, h, t0) の4つなので、最低4点
export const HYPO_INIT_DEPTH_KM = 10;
export const HYPO_STEP_GAIN = 0.9;
export const HYPO_OUTLIER_SEC = 1.0;
export const HYPO_OUTLIER_FROM_ITER = 3;
export const HYPO_RMS_EPS = 0.01;
export const HYPO_MAX_ITER = 50;
export const HYPO_MAX_DEPTH_KM = 700;
const KM_PER_DEG_LAT = 111.0;
const KM_PER_DEG_LON_EQ = 111.32;

export interface HypoObservation {
  code?: string;
  lat: number;
  lon: number;
  /** 検知時刻 (ms) */
  tMs: number;
}
export interface HypocenterEstimate {
  lat: number;
  lon: number;
  depthKm: number;
  /** 推定した発生時刻 (ms) */
  originMs: number;
  rmsSec: number;
  iterations: number;
  usedCount: number;
}

function median(a: number[]): number {
  const s = [...a].sort((x, y) => x - y);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

export function estimateHypocenter(observations: HypoObservation[], vp: number = VP_KMPS): HypocenterEstimate | null {
  const obs = observations
    .filter((o) => Number.isFinite(o.lat) && Number.isFinite(o.lon) && Number.isFinite(o.tMs))
    .sort((a, b) => a.tMs - b.tMs);
  if (obs.length < HYPO_MIN_STATIONS)
    return null;
  // 基準点: 到着順1〜3位の重心。xy は基準点からの km
  const top = obs.slice(0, 3);
  const latRef = top.reduce((s, o) => s + o.lat, 0) / 3;
  const lonRef = top.reduce((s, o) => s + o.lon, 0) / 3;
  const kmLon = KM_PER_DEG_LON_EQ * Math.cos((latRef * Math.PI) / 180);
  const tBase = obs[0].tMs;
  const st = obs.map((o) => ({
    x: (o.lon - lonRef) * kmLon,
    y: (o.lat - latRef) * KM_PER_DEG_LAT,
    t: (o.tMs - tBase) / 1000,
  }));
  let x = 0, y = 0, h = HYPO_INIT_DEPTH_KM;
  // x0,y0 は1〜3位の座標の平均(= 基準点 = 原点)
  const dist = (s: { x: number; y: number }) => Math.sqrt((s.x - x) ** 2 + (s.y - y) ** 2 + h * h);
  let t0 = st[0].t - dist(st[0]) / vp;
  let prevRms = NaN;
  let rms = NaN;
  let iter = 0;
  let used = st.length;
  for (iter = 1; iter <= HYPO_MAX_ITER; iter++) {
    const L = st.map(dist);
    const delta = st.map((s, i) => s.t - (t0 + L[i] / vp));
    const med = median(delta);
    let idx: number[] = [];
    for (let i = 0; i < st.length; i++) {
      if (iter < HYPO_OUTLIER_FROM_ITER || Math.abs(delta[i] - med) <= HYPO_OUTLIER_SEC)
        idx.push(i);
    }
    // 除外しすぎて未知数(4つ)に足りなくなったときは、中央値に近い順に最低点数だけ残す
    if (idx.length < HYPO_MIN_STATIONS) {
      idx = st.map((_, i) => i).sort((a, b) => Math.abs(delta[a] - med) - Math.abs(delta[b] - med)).slice(0, HYPO_MIN_STATIONS);
    }
    used = idx.length;
    const c = idx.reduce((s, i) => s + delta[i], 0) / idx.length;
    // 方位 (45度×8) ごとの観測点数の逆数で重み付け
    const sector = new Map<number, number>();
    const sOf = (i: number) => {
      let th = (Math.atan2(st[i].x - x, st[i].y - y) * 180) / Math.PI;
      if (th < 0) th += 360;
      return Math.floor(th / 45) % 8;
    };
    for (const i of idx) sector.set(sOf(i), (sector.get(sOf(i)) ?? 0) + 1);
    let wSum = 0, dx = 0, dy = 0, dh = 0;
    for (const i of idx) {
      const w = 1 / (sector.get(sOf(i)) as number);
      const r = delta[i] - c;
      // u_i: 観測点から推定震源へ向かう単位ベクトル
      const ux = (x - st[i].x) / L[i], uy = (y - st[i].y) / L[i], uh = h / L[i];
      dx += w * ux * vp * r; dy += w * uy * vp * r; dh += w * uh * vp * r;
      wSum += w;
    }
    rms = Math.sqrt(idx.reduce((s, i) => s + (delta[i] - c) ** 2, 0) / idx.length);
    t0 += c;
    x += (HYPO_STEP_GAIN * dx) / wSum;
    y += (HYPO_STEP_GAIN * dy) / wSum;
    h = Math.min(Math.max(h + (HYPO_STEP_GAIN * dh) / wSum, 0), HYPO_MAX_DEPTH_KM);
    if (Number.isFinite(prevRms) && Math.abs(rms - prevRms) < HYPO_RMS_EPS)
      break;
    prevRms = rms;
  }
  if (![x, y, h, t0, rms].every(Number.isFinite))
    return null;
  return {
    lat: latRef + y / KM_PER_DEG_LAT,
    lon: lonRef + x / kmLon,
    depthKm: h,
    originMs: tBase + t0 * 1000,
    rmsSec: rms,
    iterations: Math.min(iter, HYPO_MAX_ITER),
    usedCount: used,
  };
}

/** P波・S波の円の半径 (km)。地表に届く前と WAVE_END_KM 超えは null */
export { waveRadiusKm } from './psWave';
