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
  /** 'real'=公式配信、'local'=強震モニタからの独自検知・独自推定（公式情報ではない）、'demo'=模擬 */
  source?: 'real' | 'local' | 'demo';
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
  /** EEW の種別。'unknown' は配信元の電文から警報/予報を判定できない場合（SEISMO-001）。 */
  alertKind?: 'warning' | 'forecast' | 'unknown';
  /** Wolfx の仮定震源フラグ（isAssumption）。true のとき震源要素は P2P で補完しない（SEISMO-003）。 */
  isAssumption?: boolean;
  reportNumber?: number;
  /** 受信側で EEWMessage.isFinal を転記（補完時の最終報検出用）。 */
  isFinal?: boolean;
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
  /** 配信元（SEISMO-003 のマージ用）。 */
  src?: 'wolfx' | 'p2p';
  /** 同一イベント・同一報番号に対し、他配信元の情報でマージ済みの電文（再通知・再鳴動の対象外）。 */
  isEnrichment?: boolean;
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
    /** この津波予報区の第1波到達予想時刻（ISO）。気象庁は区ごとに「区内で最も早い到達時刻」を発表する（SEISMO-021） */
    firstTime?: string;
  }[];
  issuedAtMs?: number;
  /** 受信元スナップショットの信頼期限（ms）。鮮度判定に使う（SEISMO-020） */
  validUntilMs?: number;
  /** 最後に有効な発表を受信した時刻（ms）。画面表示の「最終受信」に使う */
  receivedAtMs?: number;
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
