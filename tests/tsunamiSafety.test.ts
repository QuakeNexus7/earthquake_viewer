import { describe, it, expect, vi, afterEach } from 'vitest';
import { parseWolfxTsunami } from '../src/data/realSource';
import { isTsunamiStale, TSUNAMI_STALE_GRACE_MS, type TsunamiKeepState } from '../src/calc/tsunamiStale';
import { tsunamiRows, rowArrival } from '../src/components/tsunamiPanelLogic';

const T0 = Date.parse('2026-12-07T01:00:00Z');
const snap = (over: any = {}) => ({
  status: 'active', trusted: true, validUntil: new Date(T0 + 10 * 60_000).toISOString(),
  areas: [
    { name: '宮城県', level: 'warning', maxWave: { height: 3 }, firstWave: { time: '2026-12-07T01:20:00Z' } },
    { name: '岩手県', level: 'warning', maxWave: { height: 3 }, firstWave: { time: '2026-12-07T01:45:00Z' } },
  ],
  ...over,
});
afterEach(() => vi.useRealTimers());

describe('SEISMO-020 期限切れスナップショットの継続', () => {
  it('期限切れ・不信頼は keep（警報を消さない）で、信頼期限を返す', () => {
    vi.useFakeTimers(); vi.setSystemTime(T0 + 20 * 60_000);
    const u = parseWolfxTsunami(snap());
    expect(u.kind).toBe('keep');
    if (u.kind === 'keep') expect(u.validUntilMs).toBe(T0 + 10 * 60_000);
    expect(parseWolfxTsunami(snap({ trusted: false })).kind).toBe('keep');
  });
  it('期限切れスナップショットを連続投入すると、猶予後に警告が出る（猶予内は出ない）', () => {
    vi.useFakeTimers(); vi.setSystemTime(T0);
    const set = parseWolfxTsunami(snap());
    expect(set.kind).toBe('set');
    if (set.kind !== 'set') return;
    const info = { ...set.info, receivedAtMs: T0 };
    let keep: TsunamiKeepState | null = null;
    const push = (now: number) => {
      vi.setSystemTime(now);
      const u = parseWolfxTsunami(snap());
      if (u.kind === 'keep') keep = keep ? keep : { sinceMs: now, validUntilMs: u.validUntilMs };
      return isTsunamiStale(info, keep, now);
    };
    const until = T0 + 10 * 60_000;
    expect(push(until + 1_000)).toBe(false);
    expect(push(until + TSUNAMI_STALE_GRACE_MS - 1_000)).toBe(false);
    expect(push(until + TSUNAMI_STALE_GRACE_MS + 1_000)).toBe(true);
  });
  it('有効な発表を受信中（keep なし）は期限内なら警告しない', () => {
    expect(isTsunamiStale({ validUntilMs: T0 + 600_000, receivedAtMs: T0 }, null, T0 + 60_000)).toBe(false);
  });
});

describe('SEISMO-021 区域別の到達時刻', () => {
  it('到達時刻の異なる2区域で、各行に別の時刻が入る', () => {
    vi.useFakeTimers(); vi.setSystemTime(T0);
    const u = parseWolfxTsunami(snap());
    if (u.kind !== 'set') throw new Error('set expected');
    expect(u.info.zones?.map((z) => z.firstTime)).toEqual(['2026-12-07T01:20:00.000Z', '2026-12-07T01:45:00.000Z']);
    const rows = tsunamiRows(u.info);
    const byPref = Object.fromEntries(rows.map((r) => [r.pref, r.firstTime]));
    expect(byPref['宮城県']).toBe('2026-12-07T01:20:00.000Z');
    expect(byPref['岩手県']).toBe('2026-12-07T01:45:00.000Z');
  });
  it('到達済み判定は区域別。観測がなければ「到達済み」と断定しない', () => {
    const now = Date.parse('2026-12-07T01:30:00Z');
    expect(rowArrival('2026-12-07T01:20:00.000Z', now, true).label).toBe('到達済み');
    expect(rowArrival('2026-12-07T01:20:00.000Z', now, false).label).not.toBe('到達済み');
    expect(rowArrival('2026-12-07T01:45:00.000Z', now, false).label).toBe('到達予想');
    expect(rowArrival(undefined, now, true).label).toBe('未確認');
  });
});
