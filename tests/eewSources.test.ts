import { describe, it, expect } from 'vitest';
import { handleEEW } from '../src/calc/eew';
import { createEewMerger } from '../src/calc/eewMerge';
import { parseP2PEEW, parseWolfxEEW, p2pAlertKind } from '../src/data/realSource';
import type { EEWMessage } from '../src/types/quake';

const NOW = '2026/12/07 10:00:00';
const p2p = (maxScale: number, serial = 1, extra: any = {}) => ({
  id: 'x', code: 556, time: NOW, issue: { time: NOW, eventId: 'E1', serial },
  earthquake: { originTime: NOW, arrivalTime: NOW, hypocenter: { name: '震源A', latitude: 35, longitude: 139, depth: 10, magnitude: 6 }, maxScale },
  ...extra,
});
const wolfx = (over: any = {}) => ({
  type: 'jma_eew', EventID: 'E1', Serial: 1, AnnouncedTime: NOW, OriginTime: NOW,
  Hypocenter: '震源A', Latitude: 35, Longitude: 139, Depth: 10, Magnitude: 6,
  MaxIntensity: '4', isWarn: false, isFinal: false, isAssumption: false, isCancel: false, isTraining: false, ...over,
});
const client = () => {
  const memos = new Map<string, number>();
  const log: { action: string; msg: EEWMessage }[] = [];
  const recv = (m: EEWMessage) => {
    const id = m.payload?.eventId ?? m.eventId ?? '';
    const last = memos.get(id);
    const r = handleEEW(m, id && last !== undefined ? { eventId: id, serial: last } : null);
    if (r && r.action !== '削除') memos.set(id, r.reportNumber);
    if (r) log.push({ action: r.action, msg: m });
  };
  return { recv, log };
};

describe('SEISMO-001 P2P の警報/予報判定', () => {
  it('最大震度5弱以上は警報、それ未満は種別不明（予報とは断定しない）', () => {
    expect(p2pAlertKind(45)).toBe('warning');
    expect(p2pAlertKind(70)).toBe('warning');
    expect(p2pAlertKind(40)).toBe('unknown');
    expect(p2pAlertKind(NaN)).toBe('unknown');
  });
  it('予報相当（震度4）の P2P 電文は警報にならず isForecast も未設定', () => {
    const q = parseP2PEEW(p2p(40))!.payload!;
    expect(q.alertKind).toBe('unknown');
    expect(q.isForecast).toBeUndefined();
  });
  it('震度5強の P2P 電文は警報', () => {
    const q = parseP2PEEW(p2p(50))!.payload!;
    expect(q.alertKind).toBe('warning');
    expect(q.isForecast).toBe(false);
  });
  it('Wolfx の既存動作（isWarn による種別）は変わらない', () => {
    expect(parseWolfxEEW(wolfx())!.payload!.isForecast).toBe(true);
    expect(parseWolfxEEW(wolfx({ isWarn: true }))!.payload!.alertKind).toBe('warning');
  });
});

describe('SEISMO-003 二重配信のマージ', () => {
  const setup = () => {
    const c = client();
    const merge = createEewMerger(c.recv);
    return { ...c, merge };
  };
  it('P2P 先着 → Wolfx 後着: 種別・最終報が反映され、表示は1回だけ', () => {
    const { merge, log } = setup();
    merge('p2p', parseP2PEEW(p2p(40))!);
    merge('wolfx', parseWolfxEEW(wolfx({ isWarn: true, isFinal: true }))!);
    expect(log.map((l) => l.action)).toEqual(['表示', '補完']);
    const last = log[1].msg;
    expect(last.payload!.alertKind).toBe('warning');
    expect(last.isFinal).toBe(true);
  });
  it('Wolfx 先着 → P2P 後着: 新情報なしなら通知しない（二重表示・二重鳴動なし）', () => {
    const { merge, log } = setup();
    merge('wolfx', parseWolfxEEW(wolfx({ isWarn: true }))!);
    merge('p2p', parseP2PEEW(p2p(40))!);
    expect(log.map((l) => l.action)).toEqual(['表示']);
    expect(log[0].msg.payload!.alertKind).toBe('warning');
  });
  it('Wolfx 先着で欠けた項目だけ P2P で補完される。仮定震源の座標は補完しない', () => {
    const { merge, log } = setup();
    merge('wolfx', parseWolfxEEW(wolfx({ isAssumption: true, Hypocenter: '' }))!);
    merge('p2p', parseP2PEEW(p2p(40))!);
    const last = log[log.length - 1].msg.payload!;
    expect(last.epicenterName).toBe('震源A');
    expect(last.hasHypocenter).toBe(false);
    expect(Number.isNaN(last.latitudeDeg)).toBe(true);
  });
  it('別の報番号は独立して処理される', () => {
    const { merge, log } = setup();
    merge('p2p', parseP2PEEW(p2p(40, 1))!);
    merge('wolfx', parseWolfxEEW(wolfx({ Serial: 2 }))!);
    expect(log.map((l) => l.action)).toEqual(['表示', '更新']);
  });
});
