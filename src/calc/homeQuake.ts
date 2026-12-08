// 【未接続・未実装】この関数（withHome）は画面のどこからも呼ばれていない。自宅の予想震度は表示されない。
// 防災計算として「実装済み」と誤認されないための注記（CODE-014）。使う場合は結果の検証と表示（独自計算である旨の明示）が必要。
import { haversineKm } from '../geo';
import { calcQuakeModel } from './quakeModel';
import { intensityLabel } from '../constants/colors';
import type { Quake } from '../types/quake';
export const HOME_AVS30_MPS = 250;
export function withHome(q: Quake, homeLat: number, homeLon: number, avs30Mps: number = HOME_AVS30_MPS): Quake {
  const base = { ...q, homeLatitudeDeg: homeLat, homeLongitudeDeg: homeLon, homeAvs30Mps: avs30Mps };
  if (q.hasHypocenter === false || !Number.isFinite(q.latitudeDeg) || !Number.isFinite(q.longitudeDeg)) {
    return { ...base, epicenterDistanceKm: null, homeExpectedIntensityLabel: '-', homeExpectedIntensityValue: NaN };
  }
  const d = haversineKm(q.latitudeDeg, q.longitudeDeg, homeLat, homeLon);
  if (!Number.isFinite(q.mw)) {
    return { ...base, epicenterDistanceKm: d, homeExpectedIntensityLabel: '-', homeExpectedIntensityValue: NaN };
  }
  const depth = Number.isFinite(q.depthKm) && q.depthKm > 0 ? q.depthKm : 0;
  const hypoKm = Math.sqrt(d * d + depth * depth);
  const v = calcQuakeModel(q.mw, hypoKm, avs30Mps).intensityValue;
  return { ...base, epicenterDistanceKm: d, homeExpectedIntensityLabel: intensityLabel(v), homeExpectedIntensityValue: v };
}
