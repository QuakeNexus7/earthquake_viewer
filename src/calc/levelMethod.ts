import type { ActiveShakeStation } from './shakeDetection';
export const LEVEL_METHOD_THRESHOLD_GAL = 100;
export const LEVEL_METHOD_INTENSITY_PROXY = 4.5;
export interface VerticalAccelerationObservation {
  code: string;
  name: string;
  lat: number;
  lon: number;
  peakVerticalGal: number;
}
export interface LevelMethodResult {
  exactStations: VerticalAccelerationObservation[];
  proxyStations: ActiveShakeStation[];
  triggered: boolean;
  basis: '100gal' | 'intensity-proxy' | 'none';
}
export function evaluateLevelMethod(activeReadings: ActiveShakeStation[], exactObservations: VerticalAccelerationObservation[] = []): LevelMethodResult {
  const exactStations = exactObservations.filter((o) => Number.isFinite(o.peakVerticalGal) && o.peakVerticalGal >= LEVEL_METHOD_THRESHOLD_GAL);
  const proxyStations = activeReadings.filter((r) => r.peakValue >= LEVEL_METHOD_INTENSITY_PROXY);
  if (exactStations.length > 0) {
    return { exactStations, proxyStations, triggered: true, basis: '100gal' };
  }
  if (proxyStations.length > 0) {
    return { exactStations, proxyStations, triggered: true, basis: 'intensity-proxy' };
  }
  return { exactStations, proxyStations, triggered: false, basis: 'none' };
}
