import { describe, it, expect } from 'vitest';
import { handleEEW } from '../src/calc/eew';
import { parseWolfxTsunami } from '../src/data/realSource';
import { ShakeDetector } from '../src/calc/shakeDetection';
import { calcPSWaveRecalc, calcPSWaveSimple, waveRadiusKm, VP_KMPS, VS_KMPS } from '../src/calc/psWave';
import type { EEWMessage, Quake } from '../src/types/quake';
function makeEewClient() {
  const memos = new Map<string, number>();
  return (msg: EEWMessage) => {
    const id = msg.payload?.eventId ?? msg.eventId ?? '';
    const last = memos.get(id);
    const r = handleEEW(msg, id && last !== undefined ? { eventId: id, serial: last } : null);
    if (r && r.action !== '削除')
      memos.set(id, r.reportNumber);
    if (r && r.action === '削除')
      memos.delete(id);
    return r;
  };
}
const quake = (eventId: string): Quake => ({ id: eventId, eventId, originTime: '2026-11-28T00:00:00.000Z', epicenterName: 'テスト', latitudeDeg: 35, longitudeDeg: 139, depthKm: 10, mj: 6, mw: 6, tsunamiLabel: '', tsunamiHeightM: NaN, tsunamiCoastName: '', hasHypocenter: true, source: 'real' });
const eew = (eventId: string, serial: number, isCancel = false): EEWMessage => ({ eventId, reportNumber: serial, isCancel, isFinal: false, payload: isCancel ? undefined : quake(eventId) });
describe('EEW 受信・更新・取消の整合性', () => {
  it('表示→重複破棄→更新→古い取消は無効→正しい取消で削除', () => {
    const recv = makeEewClient();
    expect(recv(eew('A', 1))?.action).toBe('表示');
    expect(recv(eew('A', 1))).toBeNull();
    expect(recv(eew('A', 3))?.action).toBe('更新');
    expect(recv(eew('A', 2))).toBeNull();
    expect(recv(eew('A', 2, true))).toBeNull();
    expect(recv(eew('A', 4, true))?.action).toBe('削除');
    expect(recv(eew('A', 4, true))?.action).toBe('削除');
  });
  it('報番号が NaN の電文は破棄', () => {
    const recv = makeEewClient();
    expect(recv({ ...eew('A', 1), reportNumber: NaN })).toBeNull();
  });
});
describe('複数地震の同時発生', () => {
  it('2つの地震の報が交互に来ても、それぞれの系列で判定される', () => {
    const recv = makeEewClient();
    expect(recv(eew('A', 1))?.action).toBe('表示');
    expect(recv(eew('B', 1))?.action).toBe('表示');
    expect(recv(eew('A', 2))?.action).toBe('更新');
    expect(recv(eew('B', 1))).toBeNull();
    expect(recv(eew('B', 2, true))?.action).toBe('削除');
    expect(recv(eew('A', 3))?.action).toBe('更新');
  });
});
describe('津波 発表・引き上げ・引き下げ・解除', () => {
  const snap = (areas: unknown[], status = 'active') => ({ status, areas, trusted: true, validUntil: new Date(Date.now() + 60_000).toISOString() });
  it('注意報→大津波警報への引き上げでラベルと高さが変わる', () => {
    const u1 = parseWolfxTsunami(snap([{ name: '沿岸A', level: 'advisory', maxWave: { height: 1 } }]));
    expect(u1.kind).toBe('set');
    if (u1.kind === 'set')
      expect(u1.info.label).toContain('注意報');
    const u2 = parseWolfxTsunami(snap([{ name: '沿岸A', level: 'major_warning', maxWave: { height: 10 } }]));
    expect(u2.kind).toBe('set');
    if (u2.kind === 'set') {
      expect(u2.info.label).toContain('大津波警報');
      expect(u2.info.heightM).toBe(10);
    }
  });
  it('一部区域の引き下げ・解除が残りの区域に影響しない', () => {
    const u = parseWolfxTsunami(snap([
      { name: '沿岸A', level: 'warning', maxWave: { height: 3 } },
      { name: '沿岸B', level: 'cleared' },
      { name: '沿岸C', level: 'advisory', maxWave: { height: 1 } },
    ]));
    expect(u.kind).toBe('set');
    if (u.kind === 'set') {
      expect(u.info.label).toContain('津波警報');
      expect(u.info.zones?.map((z) => z.name)).toEqual(['沿岸A', '沿岸C']);
    }
  });
  it('全解除は clear、状態不明は keep', () => {
    expect(parseWolfxTsunami({ status: 'cleared', areas: [] }).kind).toBe('clear');
    expect(parseWolfxTsunami({ status: 'unknown', areas: [] }).kind).toBe('keep');
  });
});
describe('強震モニター観測データ処理 (ShakeDetector)', () => {
  const r = (code: string, value: number) => ({ code, name: code, lat: 35, lon: 139, value });
  const run = (d: ShakeDetector, values: number[], start = 0) => values.map((v, i) => d.update([r('S1', v)], start + i * 1000));
  it('変化が1フレームだけでは検知せず、続けて変化すると検知する', () => {
    const d = new ShakeDetector();
    const out = run(d, [...Array<number>(30).fill(0), 0.5, 1.0]);
    expect(out[30].detected).toBe(false);
    expect(out[31].detected).toBe(true);
    expect(out[31].newlyTriggered).toHaveLength(1);
  });
  it('同じ時刻のフレーム (画像の取り直し) は二重に数えない', () => {
    const d = new ShakeDetector();
    run(d, [...Array<number>(30).fill(0), 0.5]);
    expect(d.update([r('S1', 1.0)], 30000).newlyTriggered).toHaveLength(0);
    expect(d.update([r('S1', 1.0)], 30000).newlyTriggered).toHaveLength(0);
  });
  it('変化が収まると解除され、観測点が消えると5秒で解除される', () => {
    const d = new ShakeDetector();
    const out = run(d, [...Array<number>(30).fill(0), 0.5, 1.0, ...Array<number>(20).fill(1.0)]);
    expect(out[31].detected).toBe(true);
    expect(out[out.length - 1].detected).toBe(false);
    const d2 = new ShakeDetector();
    run(d2, [...Array<number>(30).fill(0), 0.5, 1.0]);
    expect(d2.update([], 37000).detected).toBe(false);
  });
  it('NaN の読み値は無視する', () => {
    const d = new ShakeDetector();
    d.update([r('S1', NaN)], 0);
    expect(d.update([r('S1', NaN)], 1000).detected).toBe(false);
  });
});
describe('P波・S波の計算', () => {
  it('震源距離と速度から到達時刻を出す (深さ0・距離70km)', () => {
    const w = calcPSWaveRecalc(70, 0);
    expect(w.tpSec).toBeCloseTo(70 / VP_KMPS);
    expect(w.tsSec).toBeCloseTo(70 / VS_KMPS);
    expect(w.deltaSec).toBeCloseTo(70 / VS_KMPS - 70 / VP_KMPS);
  });
  it('深さは震源距離として効く (直下・深さ70km)', () => {
    const w = calcPSWaveRecalc(0, 70);
    expect(w.tpSec).toBeCloseTo(70 / VP_KMPS);
  });
  it('単純計算と再計算 (深さ0) が一致する', () => {
    expect(calcPSWaveSimple(123)).toEqual(calcPSWaveRecalc(123, 0));
  });
  it('波面の半径: 地表に届く前は null、届いた後は P が S より大きい', () => {
    expect(waveRadiusKm(VP_KMPS, 5, 100)).toBeNull();
    const t = 60;
    const rp = waveRadiusKm(VP_KMPS, t, 10)!;
    const rs = waveRadiusKm(VS_KMPS, t, 10)!;
    expect(rp).toBeGreaterThan(rs);
    expect(rp).toBeCloseTo(Math.sqrt((VP_KMPS * t) ** 2 - 100));
    expect(waveRadiusKm(VP_KMPS, -1, 10)).toBeNull();
    expect(waveRadiusKm(VP_KMPS, t, NaN)).toBeNull();
  });
});
