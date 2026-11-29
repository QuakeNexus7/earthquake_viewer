import { describe, it, expect } from 'vitest';
import { damageThresholdScale, expectsDamage, findMatchingEvent, forecastScaleOf, isSameEvent, observedScaleOf, tsunamiThreat, wavesEndSec } from '../src/calc/quakeInfo';
import { WAVE_END_KM, waveRadiusKm, VS_KMPS } from '../src/calc/psWave';
import type { Quake } from '../src/types/quake';
const T0 = Date.parse('2026-11-28T00:00:00.000Z');
const mk = (p: Partial<Quake>): Quake => ({
  id: 'x', originTime: new Date(T0).toISOString(), epicenterName: 'テスト', latitudeDeg: 35, longitudeDeg: 139, depthKm: 10, mj: 6, mw: 6,
  tsunamiLabel: '', tsunamiHeightM: NaN, tsunamiCoastName: '', hasHypocenter: true, source: 'real', ...p,
});
describe('被害の目安にする震度', () => {
  it('設定値を震度階級の数値にする (5弱=45)。不正な値は5弱', () => {
    expect(damageThresholdScale('震度3')).toBe(30);
    expect(damageThresholdScale('震度5弱')).toBe(45);
    expect(damageThresholdScale('震度6弱')).toBe(55);
    expect(damageThresholdScale('でたらめ')).toBe(45);
  });
});
describe('観測・予測の震度の読み取り', () => {
  it('観測最大震度はラベルから読む。震源に関する情報は震度3未満(0)', () => {
    expect(observedScaleOf(mk({ maxIntensityLabel: '5強' }))).toBe(50);
    expect(observedScaleOf(mk({ maxIntensityLabel: '-', issueType: 'Destination' }))).toBe(0);
    expect(observedScaleOf(mk({ maxIntensityLabel: '-', issueType: 'ScalePrompt' }))).toBeUndefined();
  });
  it('予測震度は数値があればそれを、なければラベルを使う', () => {
    expect(forecastScaleOf(mk({ maxIntensityValue: 4.5 }))).toBe(45);
    expect(forecastScaleOf(mk({ maxIntensityLabel: '6弱' }))).toBe(55);
    expect(forecastScaleOf(mk({}))).toBeUndefined();
  });
  it('津波は注意報・警報のときだけ被害ありとみなす (調査中は含めない)', () => {
    expect(tsunamiThreat(mk({ domesticTsunami: 'Warning' }))).toBe(true);
    expect(tsunamiThreat(mk({ domesticTsunami: 'Watch' }))).toBe(true);
    expect(tsunamiThreat(mk({ domesticTsunami: 'Checking' }))).toBe(false);
    expect(tsunamiThreat(mk({ domesticTsunami: 'None' }))).toBe(false);
    expect(tsunamiThreat(mk({}))).toBe(false);
  });
});
describe('被害が出そうかの判定', () => {
  const th = 45;
  it('観測震度が分かればそれを優先する (予測が大きくても観測が小さければ被害なし)', () => {
    expect(expectsDamage({ observed: 30, forecast: 55, threshold: th })).toBe(false);
  });
  it('予測が小さくても観測が大きければ被害あり', () => {
    expect(expectsDamage({ observed: 50, forecast: 30, threshold: th })).toBe(true);
  });
  it('観測がなければ予測で判断する。どちらも不明なら被害なし扱い', () => {
    expect(expectsDamage({ forecast: 45, threshold: th })).toBe(true);
    expect(expectsDamage({ forecast: 40, threshold: th })).toBe(false);
    expect(expectsDamage({ threshold: th })).toBe(false);
  });
  it('目安ちょうどは被害あり。津波の注意報・警報があれば震度が小さくても被害あり', () => {
    expect(expectsDamage({ observed: 45, threshold: th })).toBe(true);
    expect(expectsDamage({ observed: 10, tsunami: true, threshold: th })).toBe(true);
  });
  it('目安の震度を変えると判定が変わる', () => {
    expect(expectsDamage({ observed: 40, threshold: damageThresholdScale('震度4') })).toBe(true);
    expect(expectsDamage({ observed: 45, threshold: damageThresholdScale('震度5強') })).toBe(false);
  });
});
describe('公式情報と緊急地震速報の対応づけ', () => {
  it('発生時刻が近く震源も近ければ同じ地震。震源がない震度速報は時刻だけで見る', () => {
    const eew = mk({ id: 'e1', eventId: 'e1' });
    const prompt = mk({ id: 'p1', originTime: new Date(T0 + 40000).toISOString(), latitudeDeg: NaN, longitudeDeg: NaN, hasHypocenter: false });
    expect(isSameEvent(prompt, eew)).toBe(true);
    expect(isSameEvent(mk({ originTime: new Date(T0 + 400000).toISOString() }), eew)).toBe(false);
    expect(isSameEvent(mk({ latitudeDeg: 43, longitudeDeg: 143 }), eew)).toBe(false);
  });
  it('複数の緊急地震速報があるときは、発生時刻が最も近いものを選ぶ', () => {
    const a = mk({ id: 'A', eventId: 'A', originTime: new Date(T0 - 100000).toISOString() });
    const b = mk({ id: 'B', eventId: 'B', originTime: new Date(T0 + 5000).toISOString() });
    const info = mk({ id: 'i', latitudeDeg: NaN, longitudeDeg: NaN });
    expect(findMatchingEvent(info, [a, b])?.eventId).toBe('B');
    expect(findMatchingEvent(info, [])).toBeNull();
  });
});
describe('P波・S波を追い続ける時間', () => {
  it('S波が描画の終端に届く時間と一致する (それ以降は波が消える)', () => {
    for (const depth of [0, 10, 100, 400]) {
      const t = wavesEndSec(depth);
      const before = waveRadiusKm(VS_KMPS, t - 1, depth) as number;
      const after = waveRadiusKm(VS_KMPS, t + 1, depth) as number;
      expect(before).toBeLessThan(WAVE_END_KM);
      expect(after).toBeGreaterThan(WAVE_END_KM);
    }
  });
  it('深さが不明でも有限の値を返す', () => {
    expect(Number.isFinite(wavesEndSec(NaN))).toBe(true);
  });
});
