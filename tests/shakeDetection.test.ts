import { describe, it, expect, beforeEach } from 'vitest';
import { ShakeDetector, SHAKE_K_HOLD, SHAKE_COOLDOWN, SHAKE_STALE_MS, FRAME_TIME_UNCERTAINTY_MS, } from '../src/calc/shakeDetection';
import type { ShakeDetectionSnapshot } from '../src/calc/shakeDetection';
import { buildShakeBoxes } from '../src/calc/shakeGrid';
import type { KyoshinReading } from '../src/calc/kyoshin';
const st = (code: string, value: number, lat = 35.68, lon = 139.76): KyoshinReading => ({ code, name: `観測点${code}`, lat, lon, value });
// 1秒ごとに values を1つずつ入れていき、各フレームの結果を返す
const feed = (d: ShakeDetector, values: number[], startMs = 0, code = 'A'): ShakeDetectionSnapshot[] => values.map((v, i) => d.update([st(code, v)], startMs + i * 1000));
const flat = (v: number, n: number) => Array<number>(n).fill(v);
describe('ShakeDetector v2.1.0: 揺れ検知の開始', () => {
  let d: ShakeDetector;
  beforeEach(() => { d = new ShakeDetector(); });
  it('変化のない値では検知しない', () => {
    const r = feed(d, flat(1.0, 40));
    expect(r.some((s) => s.detected)).toBe(false);
  });
  it('0.1刻みのゆらぎ程度では検知しない', () => {
    const r = feed(d, Array.from({ length: 40 }, (_, i) => (i % 2 ? 0.1 : 0.0)));
    expect(r.some((s) => s.detected)).toBe(false);
  });
  it('1フレームだけの跳ねでは検知しない(5個平均が足りない)', () => {
    const r = feed(d, [...flat(0, 30), 0.5, 0.5, 0.5]);
    expect(r.some((s) => s.detected)).toBe(false);
  });
  it('急な変化が続いて5個平均が基準を超えると検知し、その時刻を記録する', () => {
    const r = feed(d, [...flat(0, 30), 0.5, 1.0]);
    expect(r[30].detected).toBe(false);
    expect(r[31].detected).toBe(true);
    expect(r[31].newlyTriggered).toHaveLength(1);
    expect(r[31].startedAtMs).toBe(31000);
    expect(r[31].activeStations[0].code).toBe('A');
  });
  it('平常時から常に大きく揺れている観測点(B が大きい)は検知しない', () => {
    const noisy = Array.from({ length: 40 }, (_, i) => (i % 2 ? 0.4 : 0.0));
    const r = feed(d, noisy);
    expect(r[39].detected).toBe(false);
  });
  it('起動直後(平常幅がまだ測れていない間)は検知を始めない', () => {
    const r = feed(d, [0, 0.5, 1.0, 1.5, 2.0]);
    expect(r.some((s) => s.detected)).toBe(false);
  });
  it('静かな観測点なら同じ程度の変化でも検知する', () => {
    const r = feed(d, [...flat(0, 30), 0.4, 0.8, 1.2]);
    expect(r[32].detected).toBe(true);
  });
  it('同じ時刻のフレームは数えない(同じ画像を2回数えて誤検知しない)', () => {
    feed(d, [...flat(0, 30), 0.5], 0);
    const t = 30000;
    const s = d.update([st('A', 1.0)], t);
    const s2 = d.update([st('A', 1.5)], t);
    expect(s2.newlyTriggered).toHaveLength(0);
    expect(s2.detected).toBe(s.detected);
  });
  it('NaNの値は無視する', () => {
    d.update([st('A', NaN)], 0);
    const s = d.update([st('A', NaN)], 1000);
    expect(s.detected).toBe(false);
  });
  it('新しく検知した観測点だけが newlyTriggered に入る', () => {
    feed(d, [...flat(0, 30), 0.5, 1.0]);
    const s = d.update([st('A', 1.5), st('B', 0)], 32000);
    expect(s.newlyTriggered).toHaveLength(0);
    expect(s.activeStations.map((x) => x.code)).toEqual(['A']);
  });
});
describe('ShakeDetector v2.1.0: 揺れ検知の継続と解除', () => {
  let d: ShakeDetector;
  let t: number;
  const push = (values: number[]) => { const r = feed(d, values, t); t += values.length * 1000; return r; };
  beforeEach(() => {
    d = new ShakeDetector();
    t = 0;
    push([...flat(0, 30), 0.5, 1.0]); // 31フレーム目で検知
  });
  it('最大値(peakValue)を保持する', () => {
    push([3.0, 2.0]);
    const r = push([2.0]);
    expect(r[0].activeStations[0].peakValue).toBe(3.0);
  });
  it('静穏になっても K_hold フレームは検知を続ける', () => {
    // 変化が止まってから S が静穏になるまで5フレーム、その後 K_hold フレームかけて保持が尽きる
    const r = push(flat(1.0, 5 + SHAKE_K_HOLD - 2));
    expect(r[r.length - 1].detected).toBe(true);
  });
  it('十分静かな状態が続くと解除する', () => {
    const r = push(flat(1.0, 5 + SHAKE_K_HOLD - 1));
    expect(r[r.length - 1].detected).toBe(false);
  });
  it('揺れが続く(静穏でない)間は検知を続ける', () => {
    const r = push(Array.from({ length: 60 }, (_, i) => 1.0 + (i % 2 ? 0.5 : 0)));
    expect(r.every((s) => s.detected)).toBe(true);
  });
  it('解除後のクールダウン中でも、新しい揺れは検知できる', () => {
    const rel = push(flat(1.0, 5 + SHAKE_K_HOLD + 2));
    expect(rel[rel.length - 1].detected).toBe(false);
    expect(SHAKE_COOLDOWN).toBeGreaterThan(0);
    const r = push([1.5, 2.0, 2.5]);
    expect(r[2].detected).toBe(true);
  });
  it('観測点が消えて5秒＋フレーム時刻の不確かさ（1秒）経つと検知を解除する', () => {
    const last = t - 1000;
    d.update([], last + SHAKE_STALE_MS + FRAME_TIME_UNCERTAINTY_MS);
    const s = d.update([], last + SHAKE_STALE_MS + FRAME_TIME_UNCERTAINTY_MS + 1);
    expect(s.detected).toBe(false);
  });
  it('reset で全状態が消える', () => {
    d.reset();
    const s = d.update([st('A', 1.0)], 100000);
    expect(s.detected).toBe(false);
  });
});
describe('buildShakeBoxes: 検知観測点から枠を作る', () => {
  it('観測点がなければ枠はできない', () => {
    expect(buildShakeBoxes([])).toEqual([]);
  });
  it('同じ格子の観測点は1つの枠にまとめ、最大震度を採る', () => {
    const stations = [
      { ...st('A', 2.0), peakValue: 2.0, triggeredAtMs: 0 },
      { ...st('B', 3.5, 35.681, 139.761), peakValue: 3.5, triggeredAtMs: 0 },
    ];
    const boxes = buildShakeBoxes(stations);
    expect(boxes).toHaveLength(1);
    expect(boxes[0].stationCount).toBe(2);
    expect(boxes[0].maxValue).toBe(3.5);
    expect(boxes[0].maxStationName).toBe('観測点B');
  });
  it('離れた場所の観測点は別々の枠になる', () => {
    const stations = [
      { ...st('A', 2.0, 35.68, 139.76), peakValue: 2.0, triggeredAtMs: 0 },
      { ...st('B', 2.0, 43.06, 141.35), peakValue: 2.0, triggeredAtMs: 0 },
    ];
    expect(buildShakeBoxes(stations)).toHaveLength(2);
  });
  it('レベル法の条件を満たした観測点を含む枠は levelTriggered になる', () => {
    const stations = [{ ...st('A', 2.0), peakValue: 2.0, triggeredAtMs: 0 }];
    const boxes = buildShakeBoxes(stations, new Set(['A']));
    expect(boxes[0].levelTriggered).toBe(true);
    const none = buildShakeBoxes(stations, new Set());
    expect(none[0].levelTriggered).toBe(false);
  });
  it('緯度経度が不正な観測点は無視する', () => {
    const stations = [{ ...st('A', 2.0, NaN, 139.76), peakValue: 2.0, triggeredAtMs: 0 }];
    expect(buildShakeBoxes(stations)).toEqual([]);
  });
});
