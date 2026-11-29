export interface Quake {
  id: string;
  originTime: string;
  epicenterName: string;
  latitudeDeg: number;
  longitudeDeg: number;
  depthKm: number;
  mj: number;
  mw: number;
  tsunamiLabel: string;
  tsunamiHeightM: number;
  tsunamiCoastName: string;
  tsunamiIssueSec?: number;
  tsunamiFirstWaveSec?: number;
  faultType?: 'プレート間' | '内陸' | 'スラブ内';
  dipDeg?: number;
  homeLatitudeDeg?: number;
  homeLongitudeDeg?: number;
  homeAvs30Mps?: number;
  epicenterDistanceKm?: number | null;
  homeExpectedIntensityLabel?: string;
  homeExpectedIntensityValue?: number;
  source?: 'real' | 'demo';
  eventId?: string;
  hasHypocenter?: boolean;
  method?: 'eew' | 'level' | 'plum' | 'unknown';
  intensityAreas?: Record<string, number>;
  forecastAreas?: Record<string, number>;
  maxIntensityLabel?: string;
  issueType?: string;
  domesticTsunami?: string;
  maxIntensityValue?: number;
  isForecast?: boolean;
  reportNumber?: number;
  faultLine?: [
    number,
    number
  ][];
  modelMj?: number;
}
export interface Station {
  id: string;
  name: string;
  latitudeDeg: number;
  longitudeDeg: number;
  avs30Mps: number;
  pArrivalSec: number | null;
  sArrivalSec: number | null;
  peakSec?: number;
  observedIntensityValue: number;
  waveformCsv: string | null;
}
export interface EEWMessage {
  reportNumber: number;
  isCancel: boolean;
  payload: Quake | null;
  eventId?: string;
  isFinal?: boolean;
  issuedAtMs?: number;
}
export interface TsunamiInfo {
  label: string;
  heightM: number;
  coastName: string;
  firstTime?: string;
  coastLevels?: Record<string, number>;
  zones?: {
    name: string;
    rank: number;
    heightM: number;
  }[];
  issuedAtMs?: number;
  observations?: TsunamiObservation[];
  commentWarning?: string;
  officialText?: string;
}
export interface TsunamiObservation {
  station: string;
  areaName?: string;
  firstWaveTime?: string;
  firstWaveHeightM?: number;
  firstWaveText?: string;
  maxHeightM?: number;
  maxTime?: string;
  maxText?: string;
  rising?: boolean;
}
