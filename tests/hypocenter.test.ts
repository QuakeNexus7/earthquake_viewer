import { describe, it, expect } from 'vitest';
import { estimateHypocenter, HYPO_MIN_STATIONS } from '../src/calc/hypocenter';
import { VP_KMPS } from '../src/calc/psWave';

const KM_LAT = 111.0;
// 震源 (lat, lon, depth) から各観測点への P 波到着時刻を作る
const make = (src: { lat: number; lon: number; depth: number }, originMs: number, pts: [number, number][], noiseSec = 0) => {
  let seed = 12345;
  const rnd = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff - 0.5; };
  return pts.map(([lat, lon], i) => {
    const kmLon = 111.32 * Math.cos((src.lat * Math.PI) / 180);
    const d = Math.sqrt(((lat - src.lat) * KM_LAT) ** 2 + ((lon - src.lon) * kmLon) ** 2 + src.depth ** 2);
    return { code: `S${i}`, lat, lon, tMs: originMs + (d / VP_KMPS + rnd() * 2 * noiseSec) * 1000 };
  });
};
const ring: [number, number][] = [
  [36.2, 139.2], [35.6, 140.4], [34.9, 139.6], [35.2, 138.5], [36.0, 139.9], [35.1, 140.0], [35.9, 138.8], [34.8, 138.9],
];
const distKm = (a: { lat: number; lon: number }, b: { lat: number; lon: number }) =>
  Math.hypot((a.lat - b.lat) * KM_LAT, (a.lon - b.lon) * 111.32 * Math.cos((b.lat * Math.PI) / 180));
describe('震源地決定 独自計算 v1.0.0', () => {
  const src = { lat: 35.5, lon: 139.5, depth: 30 };
  const originMs = 1_700_000_000_000;
  it('観測点が足りないときは null', () => {
    const obs = make(src, originMs, ring.slice(0, HYPO_MIN_STATIONS - 1));
    expect(estimateHypocenter(obs)).toBeNull();
  });
  it('NaN の観測点は数えない', () => {
    const obs = make(src, originMs, ring.slice(0, 3));
    obs.push({ code: 'X', lat: NaN, lon: 139, tMs: originMs });
    expect(estimateHypocenter(obs)).toBeNull();
  });
  it('誤差のない到着時刻から震央・発生時刻をほぼ復元する', () => {
    const e = estimateHypocenter(make(src, originMs, ring))!;
    expect(e).not.toBeNull();
    expect(distKm(e, src)).toBeLessThan(10);
    expect(Math.abs(e.originMs - originMs)).toBeLessThan(2000);
  });
  it('1秒程度の誤差(1秒刻みのフレーム)があっても震央が大きくずれない', () => {
    const e = estimateHypocenter(make(src, originMs, ring, 0.5))!;
    expect(e).not.toBeNull();
    expect(distKm(e, src)).toBeLessThan(40);
    expect(e.depthKm).toBeGreaterThanOrEqual(0);
  });
  it('入力の順序に結果が依存しない', () => {
    const obs = make(src, originMs, ring, 0.3);
    const a = estimateHypocenter(obs)!;
    const b = estimateHypocenter([...obs].reverse())!;
    expect(a.lat).toBeCloseTo(b.lat, 6);
    expect(a.lon).toBeCloseTo(b.lon, 6);
  });
  it('極端に外れた観測点は反復3回目以降で除外される', () => {
    const obs = make(src, originMs, ring);
    obs[3].tMs += 6000;
    const e = estimateHypocenter(obs)!;
    expect(e.usedCount).toBeLessThan(obs.length);
    expect(distKm(e, src)).toBeLessThan(40);
  });
});
