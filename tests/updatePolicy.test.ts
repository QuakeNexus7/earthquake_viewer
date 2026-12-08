import { describe, it, expect } from 'vitest';
import { shouldShowUpdatePrompt, UPDATE_SNOOZE_MS } from '../src/calc/updatePolicy';
const base = { available: true, alertActive: false, snoozedUntilMs: 0, nowMs: 1_000 };
describe('CODE-036 新版検出時の再読み込み方針', () => {
  it('警報系表示中は案内（＝リロード操作）を出さない', () => {
    expect(shouldShowUpdatePrompt({ ...base, alertActive: true })).toBe(false);
  });
  it('警報が終われば案内する。新版なしなら出さない', () => {
    expect(shouldShowUpdatePrompt(base)).toBe(true);
    expect(shouldShowUpdatePrompt({ ...base, available: false })).toBe(false);
  });
  it('「後で」の間は出さず、期限後に再度案内する', () => {
    const until = 1_000 + UPDATE_SNOOZE_MS;
    expect(shouldShowUpdatePrompt({ ...base, snoozedUntilMs: until })).toBe(false);
    expect(shouldShowUpdatePrompt({ ...base, snoozedUntilMs: until, nowMs: until })).toBe(true);
  });
});
