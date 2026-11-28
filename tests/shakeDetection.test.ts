import { describe, it, expect, beforeEach } from 'vitest';
import { ShakeDetector, SHAKE_TRIGGER_ON, SHAKE_TRIGGER_OFF, SHAKE_TRIGGER_OFF_MS, SHAKE_STALE_MS, } from '../src/calc/shakeDetection';
import { buildShakeBoxes } from '../src/calc/shakeGrid';
import type { KyoshinReading } from '../src/calc/kyoshin';
const st = (code: string, value: number, lat = 35.68, lon = 139.76): KyoshinReading => ({ code, name: `観測点${code}`, lat, lon, value });
describe('ShakeDetector: 揺れ検知の開始', () => {
  let d: ShakeDetector;
  beforeEach(() => { d = new ShakeDetector(); });
  it('しきい値未満では検知しない', () => {
    const s = d.update([st('A', SHAKE_TRIGGER_ON - 0.01)], 0);
    expect(s.detected).toBe(false);
    expect(s.newlyTriggered).toHaveLength(0);
  });
  it('しきい値以上が1フレームだけでは検知しない(2フレーム連続が必要)', () => {
    const s = d.update([st('A', 1.0)], 0);
    expect(s.detected).toBe(false);
  });
  it('しきい値以上が2フレーム連続で検知し、その時刻を記録する', () => {
    d.update([st('A', 1.0)], 0);
    const s = d.update([st('A', 1.1)], 1000);
    expect(s.detected).toBe(true);
    expect(s.newlyTriggered).toHaveLength(1);
    expect(s.startedAtMs).toBe(1000);
    expect(s.activeStations[0].code).toBe('A');
  });
  it('間に未満の値が入ると連続とみなさず、検知しない', () => {
    d.update([st('A', 1.0)], 0);
    d.update([st('A', 0.1)], 1000);
    const s = d.update([st('A', 1.0)], 2000);
    expect(s.detected).toBe(false);
  });
  it('同じ時刻のフレームは数えない(同じ画像を2回数えて誤検知しない)', () => {
    d.update([st('A', 1.0)], 1000);
    const s = d.update([st('A', 1.0)], 1000);
    expect(s.detected).toBe(false);
    expect(s.newlyTriggered).toHaveLength(0);
  });
  it('NaNの値は無視する', () => {
    d.update([st('A', NaN)], 0);
    const s = d.update([st('A', NaN)], 1000);
    expect(s.detected).toBe(false);
  });
  it('新しく検知した観測点だけが newlyTriggered に入る', () => {
    d.update([st('A', 1.0)], 0);
    d.update([st('A', 1.0)], 1000);
    const s = d.update([st('A', 1.0), st('B', 1.0)], 2000);
    expect(s.activeStations.map((x) => x.code).sort()).toEqual(['A']);
    expect(s.newlyTriggered).toHaveLength(0);
    const s2 = d.update([st('A', 1.0), st('B', 1.0)], 3000);
    expect(s2.newlyTriggered.map((x) => x.code)).toEqual(['B']);
  });
});
describe('ShakeDetector: 揺れ検知の継続と解除', () => {
  let d: ShakeDetector;
  beforeEach(() => {
    d = new ShakeDetector();
    d.update([st('A', 1.0)], 0);
    d.update([st('A', 1.0)], 1000);
  });
  it('最大値(peakValue)を保持する', () => {
    const s = d.update([st('A', 3.0)], 2000);
    d.update([st('A', 2.0)], 3000);
    const s3 = d.update([st('A', 2.0)], 4000);
    expect(s.activeStations[0].peakValue).toBe(3.0);
    expect(s3.activeStations[0].peakValue).toBe(3.0);
  });
  it('解除しきい値(0.2)以上の値が続く間は検知を続ける', () => {
    let t = 2000;
    for (let i = 0; i < 20; i++, t += 1000) {
      const s = d.update([st('A', SHAKE_TRIGGER_OFF + 0.05)], t);
      expect(s.detected).toBe(true);
    }
  });
  it('0.2未満が10秒続くと解除する', () => {
    d.update([st('A', 0.0)], 2000);
    const s = d.update([st('A', 0.0)], 2000 + SHAKE_TRIGGER_OFF_MS);
    expect(s.detected).toBe(false);
  });
  it('10秒未満の低下では解除しない', () => {
    d.update([st('A', 0.0)], 2000);
    const s = d.update([st('A', 0.0)], 2000 + SHAKE_TRIGGER_OFF_MS - 1000);
    expect(s.detected).toBe(true);
  });
  it('解除しきい値以上の値が入ると、低下の計時はやり直す', () => {
    d.update([st('A', 0.0)], 2000);
    d.update([st('A', 0.3)], 2000 + 6000);
    d.update([st('A', 0.0)], 2000 + 7000);
    const s = d.update([st('A', 0.0)], 2000 + 7000 + SHAKE_TRIGGER_OFF_MS - 1000);
    expect(s.detected).toBe(true);
  });
  it('観測点が消えて5秒経つと検知を解除する', () => {
    d.update([], 1000 + SHAKE_STALE_MS);
    const s = d.update([], 1000 + SHAKE_STALE_MS + 1);
    expect(s.detected).toBe(false);
  });
  it('reset で全状態が消える', () => {
    d.reset();
    const s = d.update([st('A', 1.0)], 5000);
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
