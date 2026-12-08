import { useEffect, useState } from 'react';
import { singleFlight } from './singleFlight';
import { loadAmedas, loadRadar, loadRisk } from './weather';
import type { AmedasData, RiskKind, TileSet } from './weather';

export interface WeatherState {
  radar: TileSet | null;
  risk: TileSet | null;
  amedas: AmedasData | null;
  /** 取得に失敗しているレイヤー名 */
  failed: string[];
}

// 切り替えのたびに空白にならないよう、取得済みの結果は覚えておく(古ければ取り直す)
const cache = new Map<string, { d: unknown; at: number }>();

// 有効なレイヤーだけを取得し、一定間隔で更新する。無効にしたら結果を捨てる。
function useLoaded<T>(on: boolean, key: string, load: () => Promise<T | null>, everyMs: number, onFail: (failed: boolean) => void): T | null {
  const [data, setData] = useState<T | null>(null);
  useEffect(() => {
    if (!on) { setData(null); onFail(false); return; }
    let alive = true;
    // 多重実行を防ぐ。遅い応答が積み上がって古い応答が新しい応答を上書きしない（CODE-033）。
    // キー切替・無効化時は alive=false で破棄するため、前の効果の応答は反映されない。
    const run = singleFlight(async () => {
      try {
        const d = await load();
        if (!alive) return;
        cache.set(key, { d, at: Date.now() });
        setData(d);
        onFail(d === null);
      }
      catch {
        if (alive) onFail(true);
      }
    });
    const hit = cache.get(key);
    if (hit) setData(hit.d as T | null);
    if (!hit || Date.now() - hit.at > everyMs) void run();
    const id = window.setInterval(run, everyMs);
    return () => { alive = false; window.clearInterval(id); };
  }, [on, key]);
  return data;
}

export function useWeather(radarOn: boolean, risk: RiskKind | null, amedasOn: boolean): WeatherState {
  const [failedSet, setFailedSet] = useState<Record<string, boolean>>({});
  const mark = (name: string) => (f: boolean) => setFailedSet((p) => (p[name] === f ? p : { ...p, [name]: f }));
  const radar = useLoaded(radarOn, 'radar', loadRadar, 60_000, mark('雨雲'));
  const riskSet = useLoaded(risk !== null, `risk:${risk}`, () => loadRisk(risk as RiskKind), 120_000, mark('キキクル'));
  const amedas = useLoaded(amedasOn, 'amedas', loadAmedas, 60_000, mark('アメダス'));
  return { radar, risk: riskSet, amedas, failed: Object.keys(failedSet).filter((k) => failedSet[k]) };
}
