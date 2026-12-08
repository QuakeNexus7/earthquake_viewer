import { describe, it, expect } from 'vitest';
import { tsunamiBand } from '../src/calc/tsunami';
import { calcQuakeModel } from '../src/calc/quakeModel';
import { calcLongPeriod } from '../src/calc/longPeriod';
import { calcPSWaveSimple, calcPSWaveRecalc, waveRadiusKm } from '../src/calc/psWave';
import { handleEEW } from '../src/calc/eew';
import { mjToMw } from '../src/calc/magnitude';
import { withHome } from '../src/calc/homeQuake';
import { MUNI_AREAS } from '../src/data/muniAreas';
import { parseWolfxTsunami, parseTsunamiObservations, normShindo } from '../src/data/realSource';
import { tsunamiRank } from '../src/components/tsunamiPanelLogic';
import type { Quake } from '../src/types/quake';
describe('tsunamiBand (気象庁公式区分, 生値で判定)', () => {
  it('0.2m未満は発表なし', () => {
    expect(tsunamiBand(0.19)).toBeNull();
    expect(tsunamiBand(NaN)).toBeNull();
  });
  it('境界は公式どおり (1m区分の下限は0.2以上)', () => {
    expect(tsunamiBand(0.2)).toContain('1m');
    expect(tsunamiBand(1)).toContain('1m');
    expect(tsunamiBand(1.01)).toContain('3m');
    expect(tsunamiBand(3)).toContain('3m');
    expect(tsunamiBand(5)).toContain('5m');
    expect(tsunamiBand(10)).toContain('10m（');
    expect(tsunamiBand(10.01)).toContain('10m超');
  });
  it('丸め値で帯域がずれない (0.96m は 1m区分)', () => {
    expect(tsunamiBand(0.96)).toContain('1m（予想1.0m）');
  });
});
describe('calcQuakeModel 入力ガード', () => {
  it('AVS30=0/NaNでも震度が最大値に化けない', () => {
    const a = calcQuakeModel(7, 50, 0);
    const b = calcQuakeModel(7, 50, 250);
    expect(a.intensityValue).toBeCloseTo(b.intensityValue);
    const c = calcQuakeModel(7, 50, NaN);
    expect(Number.isFinite(c.intensityValue)).toBe(true);
  });
  it('M不明なら不明(NaN)を返す', () => {
    expect(Number.isNaN(calcQuakeModel(NaN, 50, 250).intensityValue)).toBe(true);
  });
});
describe('calcLongPeriod 入力ガード', () => {
  it('AVS30=0で階級が最大に化けない', () => {
    const r = calcLongPeriod({ mj: 7, lKm: 50, hKm: 30, avs30Mps: 0, stage: 2 });
    expect(Number.isFinite(r.svaMax)).toBe(true);
  });
  it('入力不明なら svaMax は NaN', () => {
    const r = calcLongPeriod({ mj: NaN, lKm: 50, hKm: 30, avs30Mps: 250, stage: 1 });
    expect(Number.isNaN(r.svaMax)).toBe(true);
    expect(r.longPeriodClass).toBe(0);
  });
  it('ピーク周期は 1.6〜7.8秒の範囲内', () => {
    const r = calcLongPeriod({ mj: 8, lKm: 100, hKm: 40, avs30Mps: 250, stage: 1 });
    expect(r.peakPeriodSec).toBeGreaterThanOrEqual(1.6);
    expect(r.peakPeriodSec).toBeLessThanOrEqual(7.8);
  });
});
describe('psWave 一貫性', () => {
  it('Simple は深さ0の Recalc と一致する', () => {
    expect(calcPSWaveSimple(70)).toEqual(calcPSWaveRecalc(70, 0));
  });
  it('不正入力は NaN', () => {
    expect(Number.isNaN(calcPSWaveRecalc(-1, 10).tpSec)).toBe(true);
  });
  it('波の半径: 波面が地表に届くまでは null、P波はS波より速い', () => {
    expect(waveRadiusKm(7, 1, 30)).toBeNull();
    const p = waveRadiusKm(7, 60, 30)!;
    const s = waveRadiusKm(4, 60, 30)!;
    expect(p).toBeGreaterThan(s);
    expect(s).toBeGreaterThan(0);
    expect(waveRadiusKm(7, -5, 30)).toBeNull();
  });
});
describe('handleEEW', () => {
  const payload = { eventId: 'E1' } as never;
  const base = { isCancel: false, isFinal: false, payload };
  it('報番号がNaNの電文は破棄する', () => {
    expect(handleEEW({ ...base, reportNumber: NaN }, null)).toBeNull();
  });
  it('同じ報番号以下は破棄(null)、新しい報は更新になる', () => {
    const memo = { eventId: 'E1', serial: 3 };
    expect(handleEEW({ ...base, reportNumber: 3 }, memo)).toBeNull();
    expect(handleEEW({ ...base, reportNumber: 2 }, memo)).toBeNull();
    expect(handleEEW({ ...base, reportNumber: 4 }, memo)?.action).toBe('更新');
    expect(handleEEW({ ...base, reportNumber: 1 }, null)?.action).toBe('表示');
  });
});
describe('mjToMw (地震本部の換算: 陸域浅発のみ)', () => {
  it('内陸・浅い地震だけ換算する', () => {
    expect(mjToMw(7, { faultType: '内陸', depthKm: 10 })).toBeCloseTo(0.78 * 7 + 1.08);
  });
  it('プレート間・条件不明は Mw=Mj', () => {
    expect(mjToMw(7, { faultType: 'プレート間', depthKm: 10 })).toBe(7);
    expect(mjToMw(7)).toBe(7);
    expect(mjToMw(7, { faultType: '内陸', depthKm: 200 })).toBe(7);
  });
});
describe('withHome (自地点)', () => {
  const q = (over: Partial<Quake>): Quake => ({
    id: 'x', originTime: new Date().toISOString(), epicenterName: 'テスト', latitudeDeg: 35, longitudeDeg: 140,
    depthKm: 10, mj: 6, mw: 6, tsunamiLabel: '', tsunamiHeightM: NaN, tsunamiCoastName: '', source: 'real', hasHypocenter: true, ...over,
  });
  it('震源不明では距離は 0 ではなく null', () => {
    const r = withHome(q({ hasHypocenter: false, latitudeDeg: NaN, longitudeDeg: NaN }), 36, 141);
    expect(r.epicenterDistanceKm).toBeNull();
  });
  it('深い地震は浅い地震より予想震度が小さい(震源距離を使う)', () => {
    const shallow = withHome(q({ depthKm: 10 }), 35.1, 140.1);
    const deep = withHome(q({ depthKm: 300 }), 35.1, 140.1);
    expect(deep.homeExpectedIntensityValue!).toBeLessThan(shallow.homeExpectedIntensityValue!);
  });
});
describe('MUNI_AREAS 同名市町村', () => {
  it('清水町・池田町は裸名では出ず、県名付きで正しい区域を引ける', () => {
    expect(MUNI_AREAS['清水町']).toBeUndefined();
    expect(MUNI_AREAS['静岡県清水町']).toBe('静岡県東部');
    expect(MUNI_AREAS['北海道清水町']).toContain('十勝');
    expect(MUNI_AREAS['池田町']).toBeUndefined();
    expect(MUNI_AREAS['北海道池田町']).toContain('十勝');
    expect(MUNI_AREAS['岐阜県池田町']).toBe('岐阜県美濃中西部');
  });
});
describe('津波観測情報のパース (Wolfx observations)', () => {
  const payload = {
    status: 'active',
    trusted: true,
    validUntil: new Date(Date.now() + 60_000).toISOString(),
    report: { issuedAt: '2026-11-28T01:00:00.000Z' },
    areas: [{ name: 'テスト沿岸', level: 'warning', maxWave: { height: 3 }, firstWave: { time: '2026-11-28T01:10:00.000Z' } }],
    comments: { warning: '公式の説明文' },
    observations: [{
        id: 'obs1', status: 'issued',
        observed: [{
            name: 'テスト沿岸',
            stations: [
              { code: 'S1', name: '観測点A', firstWave: { time: '2026-11-28T01:12:00.000Z', height: 0.4 }, maxWave: { time: '2026-11-28T01:20:00.000Z', height: 1.2, condition: '上昇中' } },
              { code: 'S2', name: '観測点B', firstWave: { time: '2026-11-28T01:15:00.000Z', height: null, text: '微弱' }, maxWave: { height: 0.3 } },
            ],
          }],
      }],
  };
  it('観測点ごとの第1波・最大波・上昇中が取れる', () => {
    const obs = parseTsunamiObservations(payload);
    expect(obs).toHaveLength(2);
    expect(obs[0].station).toBe('観測点A');
    expect(obs[0].maxHeightM).toBe(1.2);
    expect(obs[0].rising).toBe(true);
    expect(obs[1].firstWaveText).toBe('微弱');
  });
  it('parseWolfxTsunami が観測情報と公式説明と発表時刻を引き継ぐ', () => {
    const u = parseWolfxTsunami(payload);
    expect(u.kind).toBe('set');
    if (u.kind === 'set') {
      expect(u.info.observations).toHaveLength(2);
      expect(u.info.commentWarning).toBe('公式の説明文');
      expect(u.info.issuedAtMs).toBe(Date.parse('2026-11-28T01:00:00.000Z'));
    }
  });
  it('観測が無い電文では observations は undefined', () => {
    const u = parseWolfxTsunami({ status: 'active', trusted: true, validUntil: new Date(Date.now() + 3600000).toISOString(), areas: [{ name: 'x', level: 'advisory', maxWave: { height: 0.5 } }] });
    expect(u.kind).toBe('set');
    if (u.kind === 'set')
      expect(u.info.observations).toBeUndefined();
  });
});
describe('tsunamiRank', () => {
  it('ラベルからレベルを取る', () => {
    expect(tsunamiRank('大津波警報 発表')).toBe(3);
    expect(tsunamiRank('津波警報 発表')).toBe(2);
    expect(tsunamiRank('津波注意報 発表')).toBe(1);
    expect(tsunamiRank('津波予報')).toBe(0);
  });
});
describe('BUG-004: normShindo', () => {
  it('不明値は「弱」にならず - を返す', () => {
    expect(normShindo('-')).toBe('-');
    expect(normShindo('')).toBe('-');
    expect(normShindo(undefined)).toBe('-');
    expect(normShindo(null)).toBe('-');
    expect(normShindo('不明')).toBe('-');
  });
  it('5-/6+ は 5弱/6強 に変換する', () => {
    expect(normShindo('5-')).toBe('5弱');
    expect(normShindo('5+')).toBe('5強');
    expect(normShindo('6-')).toBe('6弱');
    expect(normShindo('6+')).toBe('6強');
    expect(normShindo('7')).toBe('7');
  });
});
describe('BUG-006: 同名観測点の統合', () => {
  it('別区域の同名観測点は統合されず両方残る', () => {
    const obs = parseTsunamiObservations({
      observations: [{ observed: [
            { name: '区域A', stations: [{ name: '同名港', maxWave: { height: 0.5 } }] },
            { name: '区域B', stations: [{ name: '同名港', maxWave: { height: 0.9 } }] },
          ] }],
    });
    expect(obs).toHaveLength(2);
  });
  it('同じコードの観測点は複数報告から統合され、大きい方を残す', () => {
    const obs = parseTsunamiObservations({
      observations: [
        { observed: [{ name: '区域A', stations: [{ code: 'X1', name: '港', maxWave: { height: 0.5 } }] }] },
        { observed: [{ name: '区域A', stations: [{ code: 'X1', name: '港', maxWave: { height: 1.1 } }] }] },
      ],
    });
    expect(obs).toHaveLength(1);
    expect(obs[0].maxHeightM).toBe(1.1);
  });
});
describe('津波観測値と推定値の区別', () => {
  it('estimated に含まれる値を実測の観測状況として表示しない', () => {
    const obs = parseTsunamiObservations({
      observations: [{ estimated: [
        { name: '予報区域', stations: [{ name: '予報港', maxWave: { height: 4 } }] },
      ] }],
    });
    expect(obs).toEqual([]);
  });
  it('observed は観測状況として保持する', () => {
    const obs = parseTsunamiObservations({
      observations: [{ observed: [
        { name: '観測区域', stations: [{ name: '観測港', maxWave: { height: 0.4 } }] },
      ] }],
    });
    expect(obs).toHaveLength(1);
    expect(obs[0].maxHeightM).toBe(0.4);
  });
});
describe('津波: 全区域解除', () => {
  it('全区域が cleared なら status が active でも解除として扱う', () => {
    const u = parseWolfxTsunami({ status: 'active', trusted: true, validUntil: new Date(Date.now() + 60_000).toISOString(), areas: [{ name: 'a', level: 'cleared' }, { name: 'b', level: 'none' }] });
    expect(u.kind).toBe('clear');
  });
  it('区域情報が無い場合は keep (不明を安全と扱わない)', () => {
    const u = parseWolfxTsunami({ status: 'active', areas: [] });
    expect(u.kind).toBe('keep');
  });
  it('trusted または有効な validUntil が無い現行状態は表示しない', () => {
    const deadline = new Date(Date.now() + 3600000).toISOString();
    expect(parseWolfxTsunami({ status: 'active', validUntil: deadline, areas: [{ name: 'a', level: 'warning' }] }).kind).toBe('keep');
    expect(parseWolfxTsunami({ status: 'active', trusted: true, areas: [{ name: 'a', level: 'warning' }] }).kind).toBe('keep');
    expect(parseWolfxTsunami({ status: 'active', trusted: true, validUntil: new Date(Date.now() - 1).toISOString(), areas: [{ name: 'a', level: 'warning' }] }).kind).toBe('keep');
  });
  it('trusted 期限内なら active を表示し、期限切れ状態は現在の警報を消す', () => {
    const active = parseWolfxTsunami({ status: 'active', trusted: true, validUntil: new Date(Date.now() + 3600000).toISOString(), areas: [{ name: 'a', level: 'warning' }] });
    expect(active.kind).toBe('set');
    expect(parseWolfxTsunami({ status: 'expired', trusted: true, validUntil: new Date(Date.now() + 3600000).toISOString(), areas: [] }).kind).toBe('clear');
  });
});
