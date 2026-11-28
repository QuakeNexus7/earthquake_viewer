export type Intensity = '0' | '1' | '2' | '3' | '4' | '5弱' | '5強' | '6弱' | '6強' | '7';
export type TsunamiStatus = 'none' | 'watch' | 'advisory';
export interface Earthquake {
  id: string;
  occurredAt: string;
  place: string;
  depthKm: number;
  magnitude: number;
  maxIntensity: Intensity;
  tsunami: TsunamiStatus;
}
