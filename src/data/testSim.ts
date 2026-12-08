// テスト用の模擬データ。本物のデータと同じ経路(emitEEW / setTsunami / processKyoshinFrame)に流し込む。
import { nowMs, clockOffsetMs, clockSynced } from './clock';
import { KYOSHIN_POINTS } from './kyoshinSource';
import type { KyoshinReading } from '../calc/kyoshin';
import type { EEWMessage, Quake, TsunamiInfo } from '../types/quake';

export const TEST_EVENT_ID = 'TEST-EEW';

// ---- 緊急地震速報 ----
export type EewKind = '予報' | '警報' | '続報' | '最終報' | '取消';
let serial = 0;
export function makeEew(kind: EewKind): EEWMessage {
  if (kind === '取消') return { reportNumber: ++serial, isCancel: true, payload: null, eventId: TEST_EVENT_ID };
  const strong = kind === '警報' || kind === '続報' || kind === '最終報';
  const q: Quake = {
    id: TEST_EVENT_ID,
    eventId: TEST_EVENT_ID,
    originTime: new Date(nowMs() - 2000).toISOString(),
    epicenterName: '熊本県熊本地方（テスト）',
    latitudeDeg: 32.75,
    longitudeDeg: 130.75,
    depthKm: 10,
    mj: strong ? 6.8 : 5.2,
    mw: strong ? 6.8 : 5.2,
    tsunamiLabel: '',
    tsunamiHeightM: 0,
    tsunamiCoastName: '',
    source: 'demo',
    hasHypocenter: true,
    method: 'eew',
    isForecast: true,
    maxIntensityLabel: strong ? '6強' : '4',
    maxIntensityValue: strong ? 6.2 : 4.0,
    forecastAreas: strong ? { '熊本県': 6.2, '大分県': 5.2, '福岡県': 4.6, '長崎県': 4.4 } : { '熊本県': 4.0, '大分県': 3.0 },
    reportNumber: serial + 1,
  };
  return { reportNumber: ++serial, isCancel: false, payload: q, eventId: TEST_EVENT_ID, isFinal: kind === '最終報', issuedAtMs: nowMs() };
}

// ---- 津波 ----
export type TsunamiKind = '大津波警報' | '津波警報' | '津波注意報' | '解除';
export function makeTsunami(kind: TsunamiKind): TsunamiInfo | null {
  if (kind === '解除') return null;
  const rank = kind === '大津波警報' ? 3 : kind === '津波警報' ? 2 : 1;
  const height = rank === 3 ? 10 : rank === 2 ? 3 : 1;
  return {
    label: kind,
    heightM: height,
    coastName: '有明・八代海（テスト）',
    firstTime: new Date(nowMs() + 20 * 60_000).toISOString(),
    coastLevels: { '熊本県': rank, '長崎県': rank, '佐賀県': Math.max(rank - 1, 1) },
    zones: [
      { name: '有明・八代海', rank, heightM: height, firstTime: new Date(nowMs() + 20 * 60_000).toISOString() },
      { name: '長崎県西方', rank: Math.max(rank - 1, 1), heightM: height / 2, firstTime: new Date(nowMs() + 35 * 60_000).toISOString() },
    ],
    issuedAtMs: nowMs(),
    commentWarning: 'これはテスト表示です。実際の津波情報ではありません。',
  };
}

// ---- 揺れ検知(強震モニターの点に模擬の揺れを流す) ----
export type ShakeKind = '弱い揺れ' | '強い揺れ';
const distKm = (la1: number, lo1: number, la2: number, lo2: number) => {
  const dy = (la1 - la2) * 111;
  const dx = (lo1 - lo2) * 111 * Math.cos((la1 * Math.PI) / 180);
  return Math.hypot(dx, dy);
};
/** 12秒ぶんのフレームを1秒おきに流す。止めるときは戻り値を呼ぶ */
export function runShake(kind: ShakeKind, onFrame: (r: KyoshinReading[], at: number) => void, onDone: () => void): () => void {
  const peak = kind === '強い揺れ' ? 5.0 : 1.5;
  const radius = kind === '強い揺れ' ? 120 : 50;
  const c = { la: 32.75, lo: 130.75 };
  const start = nowMs();
  let i = 0;
  const step = () => {
    const t = i / 6; // 0→2 で立ち上がり
    const readings: KyoshinReading[] = KYOSHIN_POINTS.map((p) => {
      const d = distKm(p.la, p.lo, c.la, c.lo);
      const near = d <= radius ? (1 - d / radius) : 0;
      const v = near > 0 ? -2 + (peak + 2) * near * Math.min(t, 1) : -2;
      return { code: p.c, name: p.n, lat: p.la, lon: p.lo, value: v };
    });
    onFrame(readings, start + i * 1000);
    if (++i > 12) { window.clearInterval(id); onDone(); }
  };
  const id = window.setInterval(step, 1000);
  step();
  return () => { window.clearInterval(id); onDone(); };
}

// ---- 接続テスト ----
export interface CheckResult { name: string; ok: boolean; detail: string }
async function check(name: string, f: () => Promise<string>): Promise<CheckResult> {
  const t0 = performance.now();
  try {
    const detail = await f();
    return { name, ok: true, detail: `${detail}（${Math.round(performance.now() - t0)}ms）` };
  }
  catch (e) {
    return { name, ok: false, detail: e instanceof Error ? e.message : String(e) };
  }
}
const J = 'https://www.jma.go.jp/bosai';
async function fetchOk(url: string): Promise<Response> {
  const res = await fetch(url, { cache: 'no-store' });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res;
}
export async function runConnectionTests(): Promise<CheckResult[]> {
  const { loadRadar, loadRisk, loadAmedas } = await import('./weather');
  const tileOk = async (url: string) => {
    const res = await fetch(url.replace('{z}', '6').replace('{x}', '56').replace('{y}', '25'), { cache: 'no-store' });
    return `タイル HTTP ${res.status}`;
  };
  return Promise.all([
    check('PC時計の補正', async () => {
      if (!clockSynced()) throw new Error('まだ強震モニターと同期できていません');
      return `PCとの差 ${(clockOffsetMs() / 1000).toFixed(1)}秒`;
    }),
    check('気象庁 雨雲(時刻一覧)', async () => { const r = await loadRadar(); if (!r) throw new Error('対象時刻なし'); return `${new Date(r.validMs).toISOString()} / ${await tileOk(r.url)}`; }),
    check('気象庁 キキクル土砂', async () => { const r = await loadRisk('土砂'); if (!r) throw new Error('対象時刻なし'); return `${await tileOk(r.url)}`; }),
    check('気象庁 キキクル浸水', async () => { const r = await loadRisk('浸水'); if (!r) throw new Error('対象時刻なし'); return `${await tileOk(r.url)}`; }),
    check('気象庁 アメダス', async () => { const r = await loadAmedas(); if (!r) throw new Error('データなし'); return `${r.points.length}地点`; }),
    check('気象庁 アメダス観測点表', async () => { const r = await fetchOk(`${J}/amedas/const/amedastable.json`); return `HTTP ${r.status}`; }),
  ]);
}
