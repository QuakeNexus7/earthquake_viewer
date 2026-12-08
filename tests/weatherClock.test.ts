import { afterEach, describe, expect, it, vi } from 'vitest';
import { clockOffsetMs, nowMs, syncClock } from '../src/data/clock';
import { loadRadar } from '../src/data/weather';

describe('clock', () => {
  it('サーバー時刻との差を覚えて、nowMs に反映する', () => {
    const local = Date.now();
    syncClock(local + 5000, local); // PCが5秒遅れている
    expect(Math.abs(clockOffsetMs() - 5000)).toBeLessThan(1);
    expect(Math.abs(nowMs() - (Date.now() + 5000))).toBeLessThan(50);
  });
  it('大きなずれは即座に採用する', () => {
    const local = Date.now();
    syncClock(local - 20000, local);
    expect(Math.abs(clockOffsetMs() + 20000)).toBeLessThan(1);
  });
  it('NaN は無視する', () => {
    const before = clockOffsetMs();
    syncClock(NaN, Date.now());
    expect(clockOffsetMs()).toBe(before);
  });
});

describe('weather', () => {
  afterEach(() => vi.unstubAllGlobals());
  it('雨雲: 最新の時刻のタイルURLを作る', async () => {
    syncClock(Date.UTC(2026, 11, 6, 12, 0, 0), Date.now()); // 2026-12-06 12:00 UTC
    const list = [
      { basetime: '20261206115000', validtime: '20261206115000', elements: ['hrpns'] },
      { basetime: '20261206115500', validtime: '20261206115500', elements: ['hrpns'] },
    ];
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, json: async () => list })));
    const r = await loadRadar();
    expect(r?.url).toContain('/nowc/20261206115500/none/20261206115500/surf/hrpns/{z}/{x}/{y}.png');
    expect(r?.validMs).toBe(Date.UTC(2026, 11, 6, 11, 55, 0));
  });
  it('雨雲: 要素がなければ null', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, json: async () => [{ basetime: '1', validtime: '20261206115500', elements: [] }] })));
    expect(await loadRadar()).toBeNull();
  });
  it('取得に失敗したら例外', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: false, status: 500 })));
    await expect(loadRadar()).rejects.toThrow();
  });
});
