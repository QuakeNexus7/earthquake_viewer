// Phase 4: 安定性バグの再現テスト（CODE-003/005/006/007/008/009/010/033, API-001/011, SEISMO-006）
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Quake } from '../src/types/quake';
import { mergeHistory, openSocket, WATCHDOG_MS } from '../src/data/realSource';
import type { RealHandlers, SourceKey } from '../src/data/realSource';
import { startKyoshin, frameUrl } from '../src/data/kyoshinSource';
import type { KyoshinDeps } from '../src/data/kyoshinSource';
import { fetchWithTimeout, HttpStatusError } from '../src/data/fetchTimeout';
import { singleFlight } from '../src/data/singleFlight';
import { sweepTombstones } from '../src/calc/eewTombstone';
import { evaluateEewFreshness } from '../src/calc/eewFreshness';
import { guardedTimeout } from '../src/map/guardedTimeout';
import { getMetricsSnapshot, recordEewDiscard } from '../src/dev/metrics';

// node 環境用: window を globalThis に張る（タイマーは fake timers が globalThis 側を差し替える）
(globalThis as any).window = globalThis;

const quake = (id: string, originTime: string, over: Partial<Quake> = {}): Quake => ({
  id, originTime, epicenterName: '震源', latitudeDeg: 35, longitudeDeg: 139, depthKm: 10, mj: 5, mw: 5,
  tsunamiLabel: '', tsunamiHeightM: 0, tsunamiCoastName: '', source: 'real', ...over,
});

describe('CODE-003 履歴の再取得が WebSocket 新着を上書きしない', () => {
  it('再取得結果に無い新着（prev）が残り、先頭に来る', () => {
    const wsNew = quake('ws', '2026/12/07 10:05:00', { latitudeDeg: 38, longitudeDeg: 142, mj: 6 });
    const fetched = [quake('a', '2026/12/07 09:00:00', { latitudeDeg: 34 }), quake('b', '2026/12/07 08:00:00', { latitudeDeg: 33 })];
    const r = mergeHistory([wsNew], fetched, 10);
    expect(r.map((q) => q.id)).toEqual(['ws', 'a', 'b']);
  });
  it('同一地震は二重にならず、件数上限を守る', () => {
    const a = quake('a', '2026/12/07 09:00:00');
    const a2 = quake('a2', '2026/12/07 09:00:10');
    const r = mergeHistory([a], [a2, quake('c', '2026/12/06 01:00:00', { latitudeDeg: 30 })], 1);
    expect(r).toHaveLength(1);
  });
});

describe('SEISMO-006 EEW 鮮度判定', () => {
  const now = Date.parse('2026-12-07T10:00:00+09:00');
  it('同期済みは従来どおり 300 秒 / 未来 120 秒', () => {
    expect(evaluateEewFreshness(now - 299_000, now, true).ok).toBe(true);
    expect(evaluateEewFreshness(now - 301_000, now, true)).toEqual({ ok: false, reason: 'too-old' });
    expect(evaluateEewFreshness(now + 130_000, now, true)).toEqual({ ok: false, reason: 'too-future' });
  });
  it('未同期（PC時計）では緩い窓で受け入れる', () => {
    expect(evaluateEewFreshness(now - 400_000, now, false).ok).toBe(true);
    expect(evaluateEewFreshness(now + 200_000, now, false).ok).toBe(true);
    expect(evaluateEewFreshness(now - 700_000, now, false).ok).toBe(false);
  });
  it('時刻が無い電文は no-time で破棄', () => {
    expect(evaluateEewFreshness(undefined, now, true)).toEqual({ ok: false, reason: 'no-time' });
  });
  it('破棄は件数と理由がメトリクスに残る', () => {
    const before = getMetricsSnapshot().eewDiscarded;
    recordEewDiscard('too-old', false);
    const s = getMetricsSnapshot();
    expect(s.eewDiscarded).toBe(before + 1);
    expect(s.lastEewDiscard).toContain('too-old');
    expect(s.lastEewDiscard).toContain('未同期');
  });
});

describe('CODE-009 墓標の掃除', () => {
  it('EEW リストが変化しなくても期限切れの墓標は消える', () => {
    const m = new Map([
      ['old', { serial: 1, at: 0, cancelled: true }],
      ['new', { serial: 1, at: 29 * 60_000, cancelled: false }],
    ]);
    expect(sweepTombstones(m, 31 * 60_000)).toBe(1);
    expect([...m.keys()]).toEqual(['new']);
  });
});

describe('CODE-010 クリーンアップ後のタイマー', () => {
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { vi.useRealTimers(); });
  it('alive=false になった後は発火しても何もしない', () => {
    let alive = true;
    const cb = vi.fn();
    guardedTimeout(() => alive, cb, 1000);
    alive = false;
    vi.advanceTimersByTime(2000);
    expect(cb).not.toHaveBeenCalled();
  });
  it('alive のままなら発火する', () => {
    const cb = vi.fn();
    guardedTimeout(() => true, cb, 1000);
    vi.advanceTimersByTime(1000);
    expect(cb).toHaveBeenCalledTimes(1);
  });
});

describe('CODE-007 / CODE-033 タイムアウト付き取得', () => {
  afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });
  it('応答が返らなければ abort される', async () => {
    vi.useFakeTimers();
    vi.stubGlobal('fetch', (_u: string, init: RequestInit) => new Promise((_res, rej) => {
      init.signal!.addEventListener('abort', () => rej(new Error('aborted')));
    }));
    const p = fetchWithTimeout('http://x', 5000);
    const assertion = expect(p).rejects.toThrow('aborted');
    await vi.advanceTimersByTimeAsync(5000);
    await assertion;
  });
  it('!ok は HttpStatusError（壊れた本文を JSON として読まない）', async () => {
    vi.stubGlobal('fetch', async () => new Response('<html>', { status: 503 }));
    await expect(fetchWithTimeout('http://x', 5000)).rejects.toBeInstanceOf(HttpStatusError);
  });
  it('正常応答はそのまま返す', async () => {
    vi.stubGlobal('fetch', async () => new Response('{"a":1}', { status: 200 }));
    const r = await fetchWithTimeout('http://x', 5000);
    expect(await r.json()).toEqual({ a: 1 });
  });
  it('singleFlight: 実行中の再呼び出しは無視され、完了後は再実行できる', async () => {
    let release!: () => void;
    const fn = vi.fn(() => new Promise<void>((r) => { release = r; }));
    const run = singleFlight(fn);
    const first = run();
    expect(await run()).toBe(false);
    expect(fn).toHaveBeenCalledTimes(1);
    release();
    expect(await first).toBe(true);
    const second = run();
    release();
    await second;
    expect(fn).toHaveBeenCalledTimes(2);
  });
});

describe('CODE-008 停止後の in-flight フレームを配信しない', () => {
  it('stop() 後に取得が完了しても onFrame を呼ばない', async () => {
    let finishFetch!: (b: ArrayBuffer) => void;
    const deps: KyoshinDeps = {
      latestServerMs: async () => Date.parse('2026-12-07T10:00:00+09:00'),
      fetchBytes: () => new Promise((r) => { finishFetch = r; }),
      decode: async () => ({ data: new Uint8ClampedArray(4), width: 100000, height: 100000 }),
    };
    const onFrame = vi.fn();
    const stop = startKyoshin({ onFrame, onFail: vi.fn() }, deps);
    await new Promise((r) => setTimeout(r, 0)); // fetchBytes 呼び出しまで進める
    stop();
    finishFetch(new ArrayBuffer(8));
    await new Promise((r) => setTimeout(r, 10));
    expect(onFrame).not.toHaveBeenCalled();
  });
  it('frameUrl は要求時刻（JST）から作られる', () => {
    expect(frameUrl(Date.parse('2026-12-07T10:00:03+09:00'))).toContain('20261207/20261207100003.jma_s.gif');
  });
});

// ---- WebSocket（CODE-005 / CODE-006 / API-011）----
class FakeWS {
  static CONNECTING = 0; static OPEN = 1; static CLOSING = 2; static CLOSED = 3;
  static all: FakeWS[] = [];
  readyState = 0;
  sent: string[] = [];
  onopen: (() => void) | null = null;
  onmessage: ((e: { data: string }) => void) | null = null;
  onerror: (() => void) | null = null;
  onclose: (() => void) | null = null;
  constructor(public url: string) { FakeWS.all.push(this); }
  send(d: string) { this.sent.push(d); }
  close() { this.readyState = 3; }
  open() { this.readyState = 1; this.onopen?.(); }
  fireClose() { this.readyState = 3; this.onclose?.(); }
}
const handlers = (): RealHandlers => ({ onEEW: vi.fn(), onQuake: vi.fn(), onTsunami: vi.fn(), onStatus: vi.fn() });
const apiErrors = () => getMetricsSnapshot().apiErrors;

describe('WebSocket 再接続・watchdog', () => {
  beforeEach(() => { vi.useFakeTimers(); FakeWS.all = []; vi.stubGlobal('WebSocket', FakeWS); vi.spyOn(Math, 'random').mockReturnValue(0.5); });
  afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });

  it('CODE-005: 旧ソケットの遅延 onclose が新ソケットの ping を止めず、二重再接続もしない', () => {
    const stop = openSocket('wss://x', 'eew' as SourceKey, handlers(), () => 1, () => { });
    const a = FakeWS.all[0];
    a.open();
    a.fireClose();                       // 切断 → 再接続を予約
    vi.advanceTimersByTime(2000);        // 再接続
    expect(FakeWS.all).toHaveLength(2);
    const b = FakeWS.all[1];
    b.open();
    a.fireClose();                       // 旧ソケットの遅延した onclose（重複）
    vi.advanceTimersByTime(45_000);
    expect(b.sent).toContain('ping');    // 新ソケットの ping タイマーは生きている
    vi.advanceTimersByTime(120_000);
    expect(FakeWS.all).toHaveLength(2);  // 余計な再接続が起きていない
    stop();
  });

  it('CODE-005: 旧ソケットの遅延メッセージは配信しない', () => {
    const onJson = vi.fn();
    const stop = openSocket('wss://x', 'eew', handlers(), () => 1, onJson);
    const a = FakeWS.all[0]; a.open(); a.fireClose();
    vi.advanceTimersByTime(2000);
    const b = FakeWS.all[1]; b.open();
    a.onmessage?.({ data: '{"x":1}' });
    expect(onJson).not.toHaveBeenCalled();
    b.onmessage?.({ data: '{"x":2}' });
    expect(onJson).toHaveBeenCalledTimes(1);
    stop();
  });

  it('CODE-006: P2P は静穏 5 分で切断しない（Wolfx は 90 秒超で切断する）', () => {
    expect(WATCHDOG_MS.p2p).toBeGreaterThan(300_000);
    const stopP = openSocket('wss://p2p', 'p2p', handlers(), () => 1, () => { });
    const p = FakeWS.all[0]; p.open();
    vi.advanceTimersByTime(300_000);
    expect(p.readyState).toBe(1);
    stopP();

    const stopW = openSocket('wss://wolfx', 'eew', handlers(), () => 1, () => { });
    const w = FakeWS.all[1]; w.open();
    vi.advanceTimersByTime(120_000);
    expect(w.readyState).toBe(3);
    stopW();
  });

  it('API-011: P2P の watchdog 切断は API エラーに数えない（通常の切断は数える）', () => {
    const stop = openSocket('wss://p2p', 'p2p', handlers(), () => 1, () => { });
    const p = FakeWS.all[0]; p.open();
    const before = apiErrors();
    vi.advanceTimersByTime(WATCHDOG_MS.p2p + 40_000);
    expect(p.readyState).toBe(3);
    p.fireClose();
    expect(apiErrors()).toBe(before);   // watchdog 起因 → 数えない
    vi.advanceTimersByTime(2000);
    const p2 = FakeWS.all[1]; p2.open();
    p2.fireClose();                      // 通常の切断
    expect(apiErrors()).toBe(before + 1);
    stop();
  });
});
