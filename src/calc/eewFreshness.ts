// EEW の鮮度判定（SEISMO-006）。
// 判定基準の時刻は nowMs()（強震モニタ latest.json で補正した時計）。
// 補正に失敗している間は PC の時計しか無く、PC の時計がずれていると正規の EEW を全件捨ててしまう。
// そのため未同期時は窓を緩めて受け入れ、捨てた場合は理由付きで記録する（無言で捨てない）。
export const MAX_EEW_AGE_SEC = 300;
export const MAX_EEW_FUTURE_SEC = 120;
// 未同期時の緩い窓。値の根拠: 一般的な PC の NTP 同期外れは数分程度を想定し、
// 「同期時の窓の約2倍の過去側」「約2.5倍の未来側」とした設計値であり、公式の基準値ではない。
export const MAX_EEW_AGE_SEC_UNSYNCED = 600;
export const MAX_EEW_FUTURE_SEC_UNSYNCED = 300;

export type EewDiscardReason = 'no-time' | 'too-old' | 'too-future';
export interface EewFreshness { ok: boolean; reason?: EewDiscardReason }

export function evaluateEewFreshness(issuedAtMs: unknown, nowMs: number, clockSynced: boolean): EewFreshness {
  if (typeof issuedAtMs !== 'number' || !Number.isFinite(issuedAtMs)) return { ok: false, reason: 'no-time' };
  const maxAge = clockSynced ? MAX_EEW_AGE_SEC : MAX_EEW_AGE_SEC_UNSYNCED;
  const maxFuture = clockSynced ? MAX_EEW_FUTURE_SEC : MAX_EEW_FUTURE_SEC_UNSYNCED;
  const ageSec = (nowMs - issuedAtMs) / 1000;
  if (ageSec > maxAge) return { ok: false, reason: 'too-old' };
  if (ageSec < -maxFuture) return { ok: false, reason: 'too-future' };
  return { ok: true };
}
