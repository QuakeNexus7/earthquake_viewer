import type { Quake } from '../types/quake';
import { scaleOfLabel } from '../constants/colors';
import { haversineKm } from '../geo';
import { VS_KMPS, WAVE_END_KM } from './psWave';

// 「被害が出る」と判断する震度の選択肢 (設定画面の選択肢と同じ並び)
export const DAMAGE_INTENSITY_OPTIONS = ['震度3', '震度4', '震度5弱', '震度5強', '震度6弱'];
export const DEFAULT_DAMAGE_INTENSITY = '震度5弱';

// 設定値 ('震度5弱') を震度階級の数値 (10〜70, 5弱=45) にする。不正な値は 5弱 として扱う
export function damageThresholdScale(option: string): number {
  const s = scaleOfLabel(String(option).replace(/^震度/, ''));
  return s > 0 ? s : scaleOfLabel('5弱');
}

// 公式の震度速報・地震情報で観測された最大震度 (10〜70)。分からなければ undefined
export function observedScaleOf(info: Quake): number | undefined {
  const s = scaleOfLabel(info.maxIntensityLabel);
  if (s > 0)
    return s;
  // 「震源に関する情報」は震度3未満の地震で出るので、被害の目安には届かない
  if (info.issueType === 'Destination')
    return 0;
  return undefined;
}

// 緊急地震速報の予測最大震度 (10〜70)。分からなければ undefined
export function forecastScaleOf(ev: Quake): number | undefined {
  if (typeof ev.maxIntensityValue === 'number' && Number.isFinite(ev.maxIntensityValue))
    return Math.round(ev.maxIntensityValue * 10);
  const s = scaleOfLabel(ev.maxIntensityLabel);
  return s > 0 ? s : undefined;
}

// この地震による津波の注意報・警報が出ているか (調査中・不明は被害ありとはみなさない)
export function tsunamiThreat(info: Quake): boolean {
  return info.domesticTsunami === 'Watch' || info.domesticTsunami === 'Warning';
}

export interface DamageInput {
  observed?: number;
  forecast?: number;
  tsunami?: boolean;
  threshold: number;
}

// 被害が出ると思われるか。実際に観測された震度があればそれを優先し、なければ予測震度で判断する
export function expectsDamage({ observed, forecast, tsunami, threshold }: DamageInput): boolean {
  if (tsunami)
    return true;
  const s = observed ?? forecast;
  return s !== undefined && Number.isFinite(s) && s >= threshold;
}

const SAME_EVENT_WINDOW_MS = 180000;
const SAME_EVENT_DIST_KM = 200;
const hasEpicenter = (q: Quake): boolean => Number.isFinite(q.latitudeDeg) && Number.isFinite(q.longitudeDeg) && (q.latitudeDeg !== 0 || q.longitudeDeg !== 0);

// 2つの電文が同じ地震のものか。発生時刻が近く、両方に震源があるときは距離も近いこと
export function isSameEvent(a: Quake, b: Quake): boolean {
  const ta = Date.parse(a.originTime);
  const tb = Date.parse(b.originTime);
  if (!Number.isFinite(ta) || !Number.isFinite(tb))
    return false;
  if (Math.abs(ta - tb) > SAME_EVENT_WINDOW_MS)
    return false;
  if (hasEpicenter(a) && hasEpicenter(b) && haversineKm(a.latitudeDeg, a.longitudeDeg, b.latitudeDeg, b.longitudeDeg) > SAME_EVENT_DIST_KM)
    return false;
  return true;
}

// 発表中の緊急地震速報の中から、公式情報と同じ地震を探す (複数あれば発生時刻が最も近いもの)
export function findMatchingEvent(info: Quake, events: Quake[]): Quake | null {
  const ti = Date.parse(info.originTime);
  let best: Quake | null = null;
  let bestGap = Infinity;
  for (const ev of events) {
    if (!isSameEvent(info, ev))
      continue;
    const gap = Math.abs(Date.parse(ev.originTime) - ti);
    if (gap < bestGap) {
      best = ev;
      bestGap = gap;
    }
  }
  return best;
}

// S波が描画の終端 (WAVE_END_KM) に届くまでの、発生からの秒数
export function wavesEndSec(depthKm: number): number {
  const d = Number.isFinite(depthKm) && depthKm >= 0 ? depthKm : 0;
  return Math.sqrt(WAVE_END_KM * WAVE_END_KM + d * d) / VS_KMPS;
}

export const ISSUE_TYPE_TITLE: Record<string, string> = {
  ScalePrompt: '震度速報',
  Destination: '震源に関する情報',
  ScaleAndDestination: '震源・震度に関する情報',
  DetailScale: '各地の震度に関する情報',
  Foreign: '遠地地震に関する情報',
};

export const DOMESTIC_TSUNAMI_TEXT: Record<string, string> = {
  None: '津波の心配なし',
  Unknown: '不明',
  Checking: '調査中',
  NonEffective: '若干の海面変動 (被害の心配なし)',
  Watch: '津波注意報',
  Warning: '津波警報等',
};
