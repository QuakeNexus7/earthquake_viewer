import type { KyoshinReading } from './kyoshin';
import { haversineKm } from '../geo';
export const PLUM_RADIUS_KM = 30;
export interface PlumBoxInput {
  id: string;
  latMin: number;
  latMax: number;
  lonMin: number;
  lonMax: number;
}
export interface BoxPlum {
  boxId: string;
  intensityValue: number;
  stationCount: number;
  maxStation: string;
  radiusKm: number;
}
export function calculatePlumForBoxes(observations: KyoshinReading[], boxes: PlumBoxInput[], radiusKm = PLUM_RADIUS_KM): BoxPlum[] {
  if (radiusKm <= 0)
    return [];
  const out: BoxPlum[] = [];
  for (const box of boxes) {
    let best: KyoshinReading | null = null;
    let count = 0;
    for (const r of observations) {
      if (!Number.isFinite(r.value))
        continue;
      const nearLat = Math.min(Math.max(r.lat, box.latMin), box.latMax);
      const nearLon = Math.min(Math.max(r.lon, box.lonMin), box.lonMax);
      if (haversineKm(r.lat, r.lon, nearLat, nearLon) > radiusKm)
        continue;
      count += 1;
      if (best === null || r.value > best.value)
        best = r;
    }
    if (best)
      out.push({ boxId: box.id, intensityValue: best.value, stationCount: count, maxStation: best.name, radiusKm });
  }
  return out;
}
