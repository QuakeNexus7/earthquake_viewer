import { nowMs } from './clock';
import { fetchWithTimeout } from './fetchTimeout';

// 気象庁 API の取得タイムアウト（CODE-033）。応答が返らないと更新ループが止まるため必ず打ち切る
export const WEATHER_TIMEOUT_MS = 10_000;

// 気象庁のタイル・アメダスを取得する。
// 時刻の一覧(targetTimes)から最新を選び、そのURLだけを使う(推測した時刻のURLは叩かない)。
const BASE = 'https://www.jma.go.jp/bosai';

export interface TileSet {
  /** {z}/{x}/{y} を含むURL */
  url: string;
  /** 観測・解析の時刻(ms) */
  validMs: number;
}

interface TargetTime {
  basetime: string;
  validtime: string;
  member?: string;
  elements?: string[];
}

const parseJmaTime = (t: string): number => {
  const m = /^(\d{4})(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})$/.exec(t);
  return m ? Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6]) : NaN;
};

async function getJson<T>(url: string): Promise<T> {
  const res = await fetchWithTimeout(url, WEATHER_TIMEOUT_MS, { cache: 'no-store' });
  return (await res.json()) as T;
}

// 現在より後(予報)を除いた中で最も新しいものを選ぶ。なければ全体で最も新しいもの
function pickLatest(list: TargetTime[], element: (t: TargetTime) => string | null): { t: TargetTime; el: string } | null {
  const now = nowMs();
  const ok = list
    .map((t) => ({ t, el: element(t), v: parseJmaTime(t.validtime) }))
    .filter((x): x is { t: TargetTime; el: string; v: number } => x.el !== null && Number.isFinite(x.v));
  if (ok.length === 0) return null;
  const past = ok.filter((x) => x.v <= now + 60_000);
  const pool = past.length > 0 ? past : ok;
  return pool.reduce((a, b) => (b.v > a.v ? b : a));
}

// 雨雲レーダー(高解像度降水ナウキャスト)
export async function loadRadar(): Promise<TileSet | null> {
  const list = await getJson<TargetTime[]>(`${BASE}/jmatile/data/nowc/targetTimes_N1.json`);
  const hit = pickLatest(list, (t) => (t.elements?.includes('hrpns') ? 'hrpns' : null));
  if (!hit) return null;
  const { t, el } = hit;
  return {
    url: `${BASE}/jmatile/data/nowc/${t.basetime}/${t.member ?? 'none'}/${t.validtime}/surf/${el}/{z}/{x}/{y}.png`,
    validMs: parseJmaTime(t.validtime),
  };
}

// キキクル(危険度分布)。土砂=land、浸水=rain_mesh(なければ inund)
export type RiskKind = '土砂' | '浸水';
const RISK_ELEMENTS: Record<RiskKind, string[]> = { '土砂': ['land'], '浸水': ['rain_mesh', 'inund'] };
export async function loadRisk(kind: RiskKind): Promise<TileSet | null> {
  const list = await getJson<TargetTime[]>(`${BASE}/jmatile/data/risk/targetTimes.json`);
  const cands = RISK_ELEMENTS[kind];
  const hit = pickLatest(list, (t) => cands.find((c) => t.elements?.includes(c)) ?? null);
  if (!hit) return null;
  const { t, el } = hit;
  return {
    url: `${BASE}/jmatile/data/risk/${t.basetime}/${t.member ?? 'none'}/${t.validtime}/surf/${el}/{z}/{x}/{y}.png`,
    validMs: parseJmaTime(t.validtime),
  };
}

// アメダス
export interface AmedasPoint {
  code: string;
  name: string;
  lat: number;
  lon: number;
  temp: number | null;
  rain1h: number | null;
}
export interface AmedasData {
  points: AmedasPoint[];
  validMs: number;
}
interface AmedasStation { lat: [number, number]; lon: [number, number]; kjName?: string }
type Obs = [number, number] | undefined; // [値, 品質(0=正常)]
let amedasTable: Record<string, AmedasStation> | null = null;
const val = (o: Obs): number | null => (Array.isArray(o) && o[1] === 0 && Number.isFinite(o[0]) ? o[0] : null);

export async function loadAmedas(): Promise<AmedasData | null> {
  if (!amedasTable) amedasTable = await getJson<Record<string, AmedasStation>>(`${BASE}/amedas/const/amedastable.json`);
  const latestRes = await fetchWithTimeout(`${BASE}/amedas/data/latest_time.txt`, WEATHER_TIMEOUT_MS, { cache: 'no-store' });
  const iso = (await latestRes.text()).trim();
  const stamp = iso.replace(/\D/g, '').slice(0, 14); // 2026-12-06T20:20:00+09:00 → 20261206202000
  const obs = await getJson<Record<string, { temp?: Obs; precipitation1h?: Obs }>>(`${BASE}/amedas/data/map/${stamp}.json`);
  const points: AmedasPoint[] = [];
  for (const [code, o] of Object.entries(obs)) {
    const st = amedasTable[code];
    if (!st) continue;
    points.push({
      code,
      name: st.kjName ?? code,
      lat: st.lat[0] + st.lat[1] / 60,
      lon: st.lon[0] + st.lon[1] / 60,
      temp: val(o.temp),
      rain1h: val(o.precipitation1h),
    });
  }
  const validMs = Date.parse(iso);
  return { points, validMs: Number.isFinite(validMs) ? validMs : nowMs() };
}
