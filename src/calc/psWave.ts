export const VP_KMPS = 7;
export const VS_KMPS = 4;
export const WAVE_END_KM = 2500;
export function waveRadiusKm(vKmPerSec: number, elapsedSec: number, depthKm: number): number | null {
  if (!Number.isFinite(vKmPerSec) || vKmPerSec <= 0)
    return null;
  if (!Number.isFinite(elapsedSec) || elapsedSec < 0)
    return null;
  if (!Number.isFinite(depthKm) || depthKm < 0)
    return null;
  const R = vKmPerSec * elapsedSec;
  const sq = R * R - depthKm * depthKm;
  return sq < 0 ? null : Math.sqrt(sq);
}
export function calcPSWaveSimple(distanceKm: number) {
  return calcPSWaveRecalc(distanceKm, 0);
}
export function calcPSWaveRecalc(distanceKm: number, depthKm: number) {
  if (!Number.isFinite(distanceKm) || !Number.isFinite(depthKm) || distanceKm < 0 || depthKm < 0) {
    return { tpSec: NaN, tsSec: NaN, deltaSec: NaN };
  }
  const L = Math.sqrt(distanceKm * distanceKm + depthKm * depthKm);
  return { tpSec: L / VP_KMPS, tsSec: L / VS_KMPS, deltaSec: L / VS_KMPS - L / VP_KMPS };
}
