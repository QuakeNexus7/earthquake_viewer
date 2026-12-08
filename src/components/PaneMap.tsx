import { useEffect, useState } from 'react';
import { usePrefersReducedMotion } from './usePrefersReducedMotion';
import type { ReactNode } from 'react';
import { DEFAULT_ZOOM, JAPAN_CENTER } from '../map/projection';
import type { Point } from '../map/projection';
import { useWeather } from '../data/useWeather';
import type { WeatherState } from '../data/useWeather';
import type { RiskKind } from '../data/weather';
import type { AmedasMode } from './WeatherLayers';

// 分割したときの追加画面。表示位置とレイヤーを、メインとは別に持つ。
export interface PaneLayers {
  radar: boolean;
  risk: 'なし' | RiskKind;
  amedas: 'なし' | AmedasMode;
}
export interface PaneRenderArgs {
  zoom: number;
  center: Point;
  onCenterChange: (c: Point) => void;
  onFit: (z: number, c: Point) => void;
  weather: WeatherState;
  amedasMode: AmedasMode | null;
}
interface Props {
  index: number;
  slideshow: boolean;
  slideSec: number;
  defaults: PaneLayers;
  render: (a: PaneRenderArgs) => ReactNode;
}
// スライドショーで順番に見せる組み合わせ
const SLIDES: { title: string; layers: PaneLayers }[] = [
  { title: '雨雲レーダー', layers: { radar: true, risk: 'なし', amedas: 'なし' } },
  { title: 'キキクル（土砂災害）', layers: { radar: false, risk: '土砂', amedas: 'なし' } },
  { title: 'キキクル（浸水害）', layers: { radar: false, risk: '浸水', amedas: 'なし' } },
  { title: 'アメダス 気温', layers: { radar: false, risk: 'なし', amedas: '気温' } },
  { title: 'アメダス 降水量（1時間）', layers: { radar: false, risk: 'なし', amedas: '降水量' } },
  { title: '雨雲レーダー ＋ アメダス降水量', layers: { radar: true, risk: 'なし', amedas: '降水量' } },
];
const RISK: PaneLayers['risk'][] = ['なし', '土砂', '浸水'];
const AMEDAS: PaneLayers['amedas'][] = ['なし', '気温', '降水量'];
const key = (i: number) => `quake-app-pane-${i}-v1`;

function loadLayers(i: number, def: PaneLayers): PaneLayers {
  try {
    const raw = localStorage.getItem(key(i));
    if (!raw) return def;
    const p = JSON.parse(raw) as Partial<PaneLayers>;
    return {
      radar: typeof p.radar === 'boolean' ? p.radar : def.radar,
      risk: RISK.includes(p.risk as PaneLayers['risk']) ? (p.risk as PaneLayers['risk']) : def.risk,
      amedas: AMEDAS.includes(p.amedas as PaneLayers['amedas']) ? (p.amedas as PaneLayers['amedas']) : def.amedas,
    };
  }
  catch {
    return def;
  }
}

export function PaneMap({ index, slideshow, slideSec, defaults, render }: Props) {
  const [layers, setLayers] = useState<PaneLayers>(() => loadLayers(index, defaults));
  const [zoom, setZoom] = useState(DEFAULT_ZOOM);
  const [center, setCenter] = useState<Point>(JAPAN_CENTER);
  useEffect(() => {
    try { localStorage.setItem(key(index), JSON.stringify(layers)); }
    catch { /* 保存できなくても動作には影響しない */ }
  }, [index, layers]);
  // 自動切替: 画面ごとに少しずつずらして、並んだ画面が違うものを見せる
  const [slide, setSlide] = useState(((index - 1) * 2) % SLIDES.length);
  const [autoOverride, setAutoOverride] = useState<boolean | null>(null);
  // 「視覚効果を減らす」設定の間は自動スライドを止める（UI-004）
  const reducedMotion = usePrefersReducedMotion();
  const auto = !reducedMotion && (autoOverride ?? slideshow);
  useEffect(() => {
    if (!auto) return;
    const id = window.setInterval(() => setSlide((i) => (i + 1) % SLIDES.length), Math.max(slideSec, 3) * 1000);
    return () => window.clearInterval(id);
  }, [auto, slideSec, slide]);
  const eff = auto ? SLIDES[slide].layers : layers;
  const go = (d: number) => setSlide((i) => (i + d + SLIDES.length) % SLIDES.length);
  // 手で触ったら自動切替を止め、いま見えている状態から変える
  const edit = (f: (l: PaneLayers) => PaneLayers) => { setLayers(f(eff)); setAutoOverride(false); };
  const weather = useWeather(eff.radar, eff.risk === 'なし' ? null : eff.risk, eff.amedas !== 'なし');
  const next = <T,>(list: T[], cur: T) => list[(list.indexOf(cur) + 1) % list.length];
  return (<div className="pane">
   {render({ zoom, center, onCenterChange: setCenter, onFit: (z, c) => { setZoom(z); setCenter(c); }, weather, amedasMode: eff.amedas === 'なし' ? null : eff.amedas })}
   {auto && (<div className="pane-title" key={`t${slide}`}>{SLIDES[slide].title}</div>)}
   {auto && (<div className="pane-progress"><i key={`p${slide}`} style={{ animationDuration: `${Math.max(slideSec, 3)}s` }}/></div>)}
   <div className="pane-bar">
    {auto && <button type="button" aria-label="前のスライド" onClick={() => go(-1)}>‹</button>}
    <button type="button" className={auto ? 'on' : ''} aria-pressed={auto} title="一定時間ごとに表示を切り替えます" onClick={() => setAutoOverride(!auto)}>{auto ? `自動 ${slide + 1}/${SLIDES.length}` : '自動'}</button>
    {auto && <button type="button" aria-label="次のスライド" onClick={() => go(1)}>›</button>}
    <button type="button" className={eff.radar ? 'on' : ''} aria-pressed={eff.radar} onClick={() => edit((l) => ({ ...l, radar: !l.radar }))}>雨雲</button>
    <button type="button" className={eff.risk !== 'なし' ? 'on' : ''} onClick={() => edit((l) => ({ ...l, risk: next(RISK, l.risk) }))}>キキクル{eff.risk !== 'なし' ? `:${eff.risk}` : ''}</button>
    <button type="button" className={eff.amedas !== 'なし' ? 'on' : ''} onClick={() => edit((l) => ({ ...l, amedas: next(AMEDAS, l.amedas) }))}>アメダス{eff.amedas !== 'なし' ? `:${eff.amedas}` : ''}</button>
    <button type="button" aria-label="全国表示" onClick={() => { setZoom(DEFAULT_ZOOM); setCenter(JAPAN_CENTER); }}>全国</button>
   </div>
  </div>);
}
