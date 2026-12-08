/**
 * 新版検出時の再読み込み方針（CODE-036）。
 * - 自動リロードはしない。利用者が「今すぐ」を押したときだけ再読み込みする。
 * - EEW・津波などの警報系表示中は、案内ダイアログ自体を出さず保留する（表示を奪わない）。警報表示が終わると案内する。
 * - 「後で」を押したら一定時間は案内しない。
 */
export const UPDATE_SNOOZE_MS = 10 * 60 * 1000;

export function shouldShowUpdatePrompt(s: { available: boolean; alertActive: boolean; snoozedUntilMs: number; nowMs: number }): boolean {
  return s.available && !s.alertActive && s.nowMs >= s.snoozedUntilMs;
}
