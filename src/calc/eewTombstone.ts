// 取消・終了済み EEW の墓標（再配信された古い電文の蘇生を防ぐ）の掃除（CODE-009）。
// 以前は「EEW リスト縮小時」にしか掃除が走らず、リストが変わらない限り墓標が残り続けた。
// 呼び出し側は 60 秒間隔のタイマーで常に呼ぶ。
export const EEW_TOMBSTONE_TTL_MS = 30 * 60 * 1000;
export interface Tombstone { serial: number; at: number; cancelled: boolean }

/** 期限切れの墓標を map から削除し、削除件数を返す */
export function sweepTombstones(map: Map<string, Tombstone>, nowMs: number, ttlMs: number = EEW_TOMBSTONE_TTL_MS): number {
  let removed = 0;
  for (const [k, v] of map) {
    if (nowMs - v.at > ttlMs) {
      map.delete(k);
      removed += 1;
    }
  }
  return removed;
}
