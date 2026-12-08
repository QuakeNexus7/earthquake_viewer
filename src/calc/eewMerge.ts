import type { EEWMessage, Quake } from '../types/quake';

/**
 * EEW 二重配信（Wolfx と P2P）のマージ規則（SEISMO-003）
 *
 * - 配信元ごとに受信メモを分離し、同一イベント・同一報番号の電文は「情報量の多い方」へマージする。
 * - 原則は Wolfx 優先。Wolfx が持つ項目（警報/予報の種別・最終報・仮定震源フラグ）は常に Wolfx を採用する。
 * - 欠けた項目（震源名・座標・深さ・規模・最大震度・地域別予測）のみ P2P で補完する。
 * - ただし Wolfx が仮定震源(isAssumption)の場合は、震源要素（座標・深さ・規模）を P2P で補完しない。
 * - 先着の電文はそのまま通知する。後着で情報が増えたときだけ isEnrichment:true の再通知を1回出し、
 *   受信側は表示を差し替えるのみ（再表示・再鳴動はしない）。増えない場合は何も通知しない。
 */
type Src = 'wolfx' | 'p2p';
const missingNum = (v: unknown) => typeof v !== 'number' || !Number.isFinite(v);
const missingStr = (v: unknown) => typeof v !== 'string' || v === '' || v === '震源要素なし' || v === '-';

export function mergeQuakes(wolfx: Quake, p2p: Quake): Quake {
  const out: Quake = { ...wolfx };
  const hypoAllowed = wolfx.isAssumption !== true;
  if (hypoAllowed && wolfx.hasHypocenter === false && p2p.hasHypocenter === true) {
    out.latitudeDeg = p2p.latitudeDeg;
    out.longitudeDeg = p2p.longitudeDeg;
    out.hasHypocenter = true;
    out.method = p2p.method;
  }
  if (hypoAllowed && missingNum(out.depthKm) && !missingNum(p2p.depthKm)) out.depthKm = p2p.depthKm;
  if (hypoAllowed && missingNum(out.mj) && !missingNum(p2p.mj)) {
    out.mj = p2p.mj;
    out.mw = p2p.mw;
  }
  if (missingStr(out.epicenterName) && !missingStr(p2p.epicenterName)) out.epicenterName = p2p.epicenterName;
  if (missingStr(out.maxIntensityLabel) && !missingStr(p2p.maxIntensityLabel)) {
    out.maxIntensityLabel = p2p.maxIntensityLabel;
    out.maxIntensityValue = p2p.maxIntensityValue;
  }
  if (!out.forecastAreas && p2p.forecastAreas) out.forecastAreas = p2p.forecastAreas;
  return out;
}

export function mergeMessages(wolfx: EEWMessage, p2p: EEWMessage): EEWMessage | null {
  if (!wolfx.payload || !p2p.payload) return null;
  return {
    ...wolfx,
    payload: mergeQuakes(wolfx.payload, p2p.payload),
    isFinal: wolfx.isFinal === true,
    issuedAtMs: Math.min(wolfx.issuedAtMs ?? Infinity, p2p.issuedAtMs ?? Infinity) === Infinity
      ? undefined
      : Math.min(wolfx.issuedAtMs ?? Infinity, p2p.issuedAtMs ?? Infinity),
  };
}

const signature = (m: EEWMessage) => JSON.stringify([m.isFinal === true, m.payload]);
const MAX_ENTRIES = 100;

export function createEewMerger(emit: (m: EEWMessage) => void) {
  // 配信元ごとの最新電文（イベントID単位）
  const memo: Record<Src, Map<string, EEWMessage>> = { wolfx: new Map(), p2p: new Map() };
  // 通知済みの内容（イベントID:報番号 → 署名）
  const emitted = new Map<string, string>();
  const prune = () => {
    while (emitted.size > MAX_ENTRIES) emitted.delete(emitted.keys().next().value as string);
    for (const s of ['wolfx', 'p2p'] as Src[])
      while (memo[s].size > MAX_ENTRIES) memo[s].delete(memo[s].keys().next().value as string);
  };
  return (src: Src, msg: EEWMessage) => {
    const id = msg.payload?.eventId ?? msg.eventId ?? '';
    const tagged: EEWMessage = { ...msg, src };
    if (msg.isCancel || !msg.payload || !id) {
      emit(tagged);
      return;
    }
    const prev = memo[src].get(id);
    if (!prev || tagged.reportNumber >= prev.reportNumber) memo[src].set(id, tagged);
    const other = memo[src === 'wolfx' ? 'p2p' : 'wolfx'].get(id);
    const key = `${id}:${tagged.reportNumber}`;
    if (!other || other.reportNumber !== tagged.reportNumber || !other.payload) {
      // 相手側に同一報番号がない → そのまま通知（既存の報番号ルールで重複は破棄される）
      if (!emitted.has(key)) emitted.set(key, signature(tagged));
      emit(tagged);
      prune();
      return;
    }
    const merged = src === 'wolfx' ? mergeMessages(tagged, other) : mergeMessages(other, tagged);
    if (!merged) return;
    const sig = signature(merged);
    const was = emitted.get(key);
    if (was === sig) return;
    emitted.set(key, sig);
    emit(was === undefined ? merged : { ...merged, isEnrichment: true });
    prune();
  };
}
