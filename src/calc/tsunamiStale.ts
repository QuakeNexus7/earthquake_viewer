/**
 * 津波情報の鮮度判定（SEISMO-020）。
 *
 * Wolfx の津波スナップショットは、信頼フラグと信頼期限（validUntil）が有効な間だけ現在の発表として扱える。
 * 期限切れ・不信頼のスナップショット（parseWolfxTsunami が kind:'keep' を返す）が続いても、
 * 表示中の警報を勝手に消してはならない（不明を安全と扱わない）。代わりに、一定の猶予を超えたら
 * 「情報の更新が止まっています」という警告を重ねる。
 */

/**
 * 信頼期限（validUntil）を過ぎてから警告を出すまでの猶予。
 * 根拠: 津波情報は発表・更新が数分単位で行われ、受信側の再取得・再接続にも数分を要しうるため、
 * 期限切れ直後の一時的な遅延で警告を乱発しないよう 5 分を目安とした（経験的な値で、公式の規定ではない）。
 */
export const TSUNAMI_STALE_GRACE_MS = 5 * 60 * 1000;

export interface TsunamiKeepState {
  /** 最初の keep（期限切れ/不信頼スナップショット）を受信した時刻。有効な発表を受信するとリセットされる */
  sinceMs: number;
  /** keep 電文に含まれていた信頼期限。不明なら NaN */
  validUntilMs: number;
}

export function tsunamiStaleDeadline(info: { validUntilMs?: number; receivedAtMs?: number }, keep: TsunamiKeepState | null): number {
  const infoUntil = Number.isFinite(info.validUntilMs) ? (info.validUntilMs as number) : (info.receivedAtMs ?? NaN);
  // 信頼期限が分からない keep は、受信開始時刻を基準にする
  const keepBase = keep ? (Number.isFinite(keep.validUntilMs) ? keep.validUntilMs : keep.sinceMs) : NaN;
  const base = Math.max(Number.isFinite(infoUntil) ? infoUntil : -Infinity, Number.isFinite(keepBase) ? keepBase : -Infinity);
  return (Number.isFinite(base) ? base : NaN) + TSUNAMI_STALE_GRACE_MS;
}

export function isTsunamiStale(info: { validUntilMs?: number; receivedAtMs?: number }, keep: TsunamiKeepState | null, nowMs: number): boolean {
  const deadline = tsunamiStaleDeadline(info, keep);
  // 基準時刻が全く分からない場合は、更新状況を確認できないものとして警告側に倒す
  return !Number.isFinite(deadline) || nowMs > deadline;
}
