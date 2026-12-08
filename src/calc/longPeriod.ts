// 【未接続・未実装】calcLongPeriod は画面のどこからも呼ばれていない。長周期地震動階級は本アプリでは算出・表示していない。
// 防災計算として「実装済み」と誤認されないための注記（CODE-014）。係数・式の出典は未確認で、公式の階級予測とは別物。
export const PERIODS: number[] = Array.from({ length: 32 }, (_, i) => Math.round((1.6 + 0.2 * i) * 10) / 10);
const C = {
  pL: 0.6, nL: 0.5, tL: 0.0015, uL: -0.002, vL: -1.9, rL: 0.003, sL: 0.5,
  fL: 1.83, gL: 0.66, hL: 0, q: 0, sigmaG: 1.0, bmax: 0,
};
const Z1_KM = 1.0;
const H_SED_M = 200;
const VS_SED = 250;
export interface LongPeriodInput {
  mj: number;
  lKm: number;
  hKm: number;
  avs30Mps: number;
  stage: 1 | 2;
}
export interface LongPeriodResult {
  svaMax: number;
  longPeriodClass: number;
  peakPeriodSec: number;
  stage: 1 | 2 | 3;
  isFinal: boolean;
}
export function svaToClass(sva: number): number {
  if (!Number.isFinite(sva))
    return 0;
  if (sva < 5)
    return 0;
  if (sva < 15)
    return 1;
  if (sva < 50)
    return 2;
  if (sva < 100)
    return 3;
  return 4;
}
export function calcLongPeriod(inp: LongPeriodInput): LongPeriodResult {
  const avs30 = Number.isFinite(inp.avs30Mps) && inp.avs30Mps > 0 ? inp.avs30Mps : 250;
  if (!Number.isFinite(inp.mj) || !Number.isFinite(inp.lKm) || !Number.isFinite(inp.hKm)) {
    return { svaMax: NaN, longPeriodClass: 0, peakPeriodSec: PERIODS[0], stage: inp.stage, isFinal: false };
  }
  const mw = inp.mj;
  const lf = Math.pow(10, 0.5 * mw - 1.9);
  const R = Math.max(inp.lKm - lf / 2, 1);
  const t0 = (4 * H_SED_M) / VS_SED;
  let best = -Infinity;
  let bestT = PERIODS[0];
  for (const T of PERIODS) {
    const logBase = C.pL * mw - C.nL * Math.log10(R + C.rL * Math.pow(10, C.sL * mw)) - C.tL * R + C.uL * inp.hKm + C.vL;
    let logSurf = logBase;
    if (inp.stage === 2) {
      const logAmp = C.fL - C.gL * Math.log10(avs30) + C.hL * Math.log10(Z1_KM) +
        C.q * Math.exp(-Math.pow(Math.log10(T / t0), 2) / (2 * C.sigmaG * C.sigmaG));
      logSurf = logBase + logAmp;
    }
    if (logSurf > best) {
      best = logSurf;
      bestT = T;
    }
  }
  const svaMax = Math.pow(10, best + C.bmax);
  void bestT;
  const peak = PERIODS.reduce((a, b) => (Math.abs(b - t0) < Math.abs(a - t0) ? b : a), PERIODS[0]);
  return { svaMax, longPeriodClass: svaToClass(svaMax), peakPeriodSec: peak, stage: inp.stage, isFinal: false };
}
