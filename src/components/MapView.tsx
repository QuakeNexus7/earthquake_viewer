import { CAMERA, createCamera, fit, selectPoints, step } from '../map/autoCamera';
import { FORECAST_SYNTH_LABEL, LOCAL_ESTIMATE_LABEL } from '../calc/localDetect';
import { useEffect, useRef, useState, useLayoutEffect } from 'react';
import { JAPAN_BOX, JAPAN_CENTER, MAX_ZOOM, MIN_ZOOM, latLonToSvg } from '../map/projection';
import { MapCanvas } from './MapCanvas';
import { WeatherLayers } from './WeatherLayers';
import type { AmedasMode } from './WeatherLayers';
import type { WeatherState } from '../data/useWeather';
import type { Point } from '../map/projection';
import { INTENSITY_COLORS, badgeStyle, intensityLabel } from '../constants/colors';
import { destinationPointKm } from '../geo';
import type { ShakeBox } from '../calc/shakeGrid';
import { loadAreaLevel } from '../map/areaMap';
import type { Station } from '../types/quake';
import { guardedTimeout } from '../map/guardedTimeout';
const SCALE = 0.0002834890929689943;
const DEFAULT_PADDING = 40;
const DEFAULT_MIN_SPAN_KM = 200;
export interface QuakeOverlay {
  id?: string;
  maxIntensityValue?: number;
  latDeg: number;
  lonDeg: number;
  pRadiusKm: number | null;
  sRadiusKm: number | null;
  stations: Station[];
  faultLine?: [
    number,
    number
  ][];
  elapsedSec?: number | null;
  wavesEnded?: boolean;
  /** 強震モニタからの独自推定（公式情報ではない）。凡例に注記を常時表示する */
  estimated?: boolean;
}
interface Props {
  /** 地図 Canvas の代替テキスト（UI-001） */
  ariaLabel?: string;
  // 地震履歴などで選んだ震源へ移動する (押すたびに別オブジェクトにする)
  cameraPoints?: { lat: number; lon: number; value: number }[];
  eewActive?: boolean;
  flyTo?: { lat: number; lon: number } | null;
  zoom: number;
  center: Point;
  onCenterChange: (c: Point) => void;
  onFit: (zoom: number, center: Point) => void;
  fitToken: number;
  shakeFitToken?: number;
  homeToken?: number;
  autoFit?: boolean;
  animateFit?: boolean;
  fitPaddingPx?: number;
  minFitSpanKm?: number;
  quakes: QuakeOverlay[];
  onMapReady?: (ok: boolean) => void;
  kyoshinDots?: {
    id: string;
    latitudeDeg: number;
    longitudeDeg: number;
    value: number;
  }[];
  oceanDots?: {
    id: string;
    latitudeDeg: number;
    longitudeDeg: number;
  }[];
  shakeBoxes?: ShakeBox[];
  highlightPrefs?: string[];
  areaIntensities?: Record<string, number>;
  forecastAreas?: Record<string, number>;
  /** forecastAreas が公式発表ではなく独自計算で合成した値であることを凡例に示す */
  forecastSynthesized?: boolean;
  idleQuake?: {
    id: string;
    latitudeDeg: number;
    longitudeDeg: number;
  } | null;
  focusEventId?: string | null;
  weather?: WeatherState;
  amedasMode?: AmedasMode | null;
  weatherOpacity?: number;
  tsunamiCoasts?: Record<string, number>;
  newQuakeInfo?: {
    token: number;
    lat: number;
    lon: number;
    mj: number;
  } | null;
}
const TSUNAMI_LEGEND: Record<number, {
  label: string;
  bg: string;
  fg: string;
}> = {
  3: { label: '大津波警報', bg: '#C800FF', fg: '#FFFFFF' },
  2: { label: '津波警報', bg: '#FF2800', fg: '#FFFFFF' },
  1: { label: '津波注意報', bg: '#FFE600', fg: '#000000' },
  0: { label: '津波予報', bg: '#0090FF', fg: '#FFFFFF' },
};
const boxTone = (v: number) => {
  const label = intensityLabel(v);
  return { label, ...(INTENSITY_COLORS[label] ?? INTENSITY_COLORS['1']) };
};
const casing = (tone: {
  fg: string;
}) => (tone.fg === '#FFFFFF' ? '#FFFFFF' : '#000000');
const FLY_TO_ZOOM = 9;
// 地図を動かせる範囲は世界全体 (経度 -180〜180、緯度 -85〜85) の中だけにする
const WORLD_X0 = latLonToSvg(0, -180).x;
const WORLD_X1 = latLonToSvg(0, 180).x;
const WORLD_Y0 = latLonToSvg(85, 0).y;
const WORLD_Y1 = latLonToSvg(-85, 0).y;
const clampCenterToJapan = (c: Point, vw: number, vh: number): Point => {
  const W = WORLD_X1 - WORLD_X0, H = WORLD_Y1 - WORLD_Y0;
  // 表示範囲が世界より大きい場合は中央に固定する
  const x = vw >= W ? (WORLD_X0 + WORLD_X1) / 2 : Math.min(Math.max(c.x, WORLD_X0 + vw / 2), WORLD_X1 - vw / 2);
  const y = vh >= H ? (WORLD_Y0 + WORLD_Y1) / 2 : Math.min(Math.max(c.y, WORLD_Y0 + vh / 2), WORLD_Y1 - vh / 2);
  return { x, y };
};
const textWidth = (t: string) => Array.from(t).reduce((w, ch) => w + (ch.charCodeAt(0) > 255 ? 15 : 9), 14);
const boxDetail = (b: ShakeBox) => `| ${b.stationCount}点${b.plumValue !== undefined ? ` | PLUM ${b.plumValue.toFixed(1)}` : ''}`;
const BADGE_H = 26;
const BADGE_STEP = 32;
export function MapView({ ariaLabel = '地図', zoom, center, onCenterChange, onFit, fitToken, shakeFitToken = 0, homeToken = 0, autoFit = false, animateFit = true, fitPaddingPx = DEFAULT_PADDING, minFitSpanKm = DEFAULT_MIN_SPAN_KM, quakes, onMapReady, kyoshinDots = [], oceanDots = [], shakeBoxes = [], highlightPrefs = [], areaIntensities, forecastAreas, forecastSynthesized = false, focusEventId, tsunamiCoasts, weather, amedasMode = null, weatherOpacity = 0.7, idleQuake = null, newQuakeInfo = null, flyTo = null, cameraPoints = [], eewActive = false }: Props) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const tsunamiOn = !!tsunamiCoasts && Object.keys(tsunamiCoasts).length > 0;
  const [size, setSize] = useState({ w: 1190, h: 912 });
  const drag = useRef<{
    sx: number;
    sy: number;
    c: Point;
  } | null>(null);
  const [dragging, setDragging] = useState(false);
  useEffect(() => {
    const el = wrapRef.current;
    if (!el)
      return;
    const ro = new ResizeObserver(() => setSize({ w: el.clientWidth, h: el.clientHeight }));
    ro.observe(el);
    setSize({ w: el.clientWidth, h: el.clientHeight });
    return () => ro.disconnect();
  }, []);
  const s0 = Math.min((size.w - DEFAULT_PADDING * 2) / JAPAN_BOX.width, (size.h - DEFAULT_PADDING * 2) / JAPAN_BOX.height);
  const s = s0 * Math.pow(2, zoom - 7);
  const vw = size.w / s;
  const vh = size.h / s;
  const vx = center.x - vw / 2;
  const vy = center.y - vh / 2;
  const toPx = (p: Point) => ({ x: (p.x - vx) * s, y: (p.y - vy) * s });
  const wavePoints = (latDeg: number, lonDeg: number, radiusKm: number) => {
    const pts: string[] = [];
    for (let bearing = 0; bearing < 360; bearing += 5) {
      const d = destinationPointKm(latDeg, lonDeg, bearing, radiusKm);
      const p = toPx(latLonToSvg(d.lat, d.lon));
      pts.push(`${p.x},${p.y}`);
    }
    return pts.join(' ');
  };
  const labelPlacements = (() => {
    const placed: {
      x: number;
      y: number;
      w: number;
      h: number;
    }[] = [];
    return shakeBoxes.map((b) => {
      const tl = toPx(latLonToSvg(b.latMax, b.lonMin));
      const tone = boxTone(b.maxValue);
      const w1 = textWidth(`震度${tone.label}`);
      const w2 = textWidth(boxDetail(b));
      const w = w1 + w2;
      const x = Math.min(Math.max(tl.x, 0), Math.max(size.w - w - 2, 0));
      const base = tl.y - 30 < 2 ? tl.y + 4 : tl.y - 30;
      let ly = base;
      const hits = (y: number) => placed.some((q) => x < q.x + q.w && q.x < x + w && y < q.y + q.h && q.y < y + BADGE_H);
      while (hits(ly) && ly < size.h - BADGE_H - 4)
        ly += BADGE_STEP;
      placed.push({ x, y: ly, w, h: BADGE_H });
      return { b, tone, tl, x, ly, w1, w2, shifted: ly !== base };
    });
  })();
  const minSpanSvg = minFitSpanKm * 1000 * SCALE;
  const latest = useRef({ quakes, s0, size, onFit, shakeBoxes, view: { vx, vy, vw, vh }, padding: fitPaddingPx, minSpanSvg, animateFit });
  latest.current = { quakes, s0, size, onFit, shakeBoxes, view: { vx, vy, vw, vh }, padding: fitPaddingPx, minSpanSvg, animateFit };
  const goalRef = useRef<{
    z: number;
    c: Point;
  } | null>(null);
  const rafRef = useRef(0);
  const lastOutRef = useRef(0);
  const cancelAnim = () => {
    if (rafRef.current)
      cancelAnimationFrame(rafRef.current);
    rafRef.current = 0;
    goalRef.current = null;
  };
  useEffect(() => cancelAnim, []);
  const startChase = () => {
    if (rafRef.current)
      return;
    const tick = () => {
      rafRef.current = 0;
      const goal = goalRef.current;
      if (!goal)
        return;
      const v = view.current;
      const dz = goal.z - v.zoom;
      const dx = goal.c.x - v.center.x, dy = goal.c.y - v.center.y;
      const shiftPx = Math.hypot(dx * v.s, dy * v.s);
      if (Math.abs(dz) < 0.02 && shiftPx < 2) {
        latest.current.onFit(goal.z, goal.c);
        goalRef.current = null;
        return;
      }
      let k: number;
      if (dz < -0.02)
        k = 0.22;
      else if (dz > 0.02) {
        if (performance.now() - lastOutRef.current < 3000) {
          rafRef.current = requestAnimationFrame(tick);
          return;
        }
        k = 0.07;
      }
      else
        k = 0.12;
      latest.current.onFit(v.zoom + dz * k, { x: v.center.x + dx * k, y: v.center.y + dy * k });
      rafRef.current = requestAnimationFrame(tick);
    };
    rafRef.current = requestAnimationFrame(tick);
  };
  const setGoal = (z: number, c: Point) => {
    const gz = Math.round(z / 0.25) * 0.25;
    const cur = view.current;
    const base = goalRef.current ?? { z: cur.zoom, c: cur.center };
    const shiftPx = Math.hypot((c.x - base.c.x) * cur.s, (c.y - base.c.y) * cur.s);
    if (Math.abs(gz - base.z) < 0.15 && shiftPx < Math.min(cur.size.w, cur.size.h) * 0.05)
      return;
    if (gz < cur.zoom - 0.02)
      lastOutRef.current = performance.now();
    goalRef.current = { z: gz, c };
    startChase();
  };
  const computeFit = (minX: number, maxX: number, minY: number, maxY: number) => {
    const { s0: base, size: sz, padding, minSpanSvg: minSpan } = latest.current;
    const cx = (minX + maxX) / 2, cy = (minY + maxY) / 2;
    const spanX = Math.max(maxX - minX, minSpan), spanY = Math.max(maxY - minY, minSpan);
    const pad = Math.min(180, Math.max(padding, Math.round(0.15 * Math.min(sz.w, sz.h))));
    const sFit = Math.min((sz.w - pad * 2) / spanX, (sz.h - pad * 2) / spanY);
    const z = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, 7 + Math.log2(sFit / base)));
    return { z, c: { x: cx, y: cy } };
  };
  type FitKind = 'EEW' | 'SHAKE' | 'TSUNAMI_ALERT' | 'TSUNAMI_LOW' | 'LAST' | 'HOME' | 'QUAKE_INFO';
  const FIT_PRIO: Record<FitKind, number> = { HOME: 0, LAST: 1, QUAKE_INFO: 1, TSUNAMI_LOW: 2, SHAKE: 3, EEW: 4, TSUNAMI_ALERT: 5 };
  const IDLE_ZOOM_KM = 25;
  const FIT_PRIORITY_WINDOW_MS = 10000;
  const FIT_MANUAL_HOLD_MS = 15000;
  const FIT_RADIUS_CAP_KM = 300;
  const SMALL_QUAKE_MAX = 4.5;
  const lastFitRef = useRef<{
    prio: number;
    kind: FitKind | null;
    at: number;
  }>({ prio: -1, kind: null, at: 0 });
  const manualHoldRef = useRef(0);
  const idleRef = useRef(idleQuake);
  idleRef.current = idleQuake;
  const prevShakeRef = useRef(false);
  const trackedRef = useRef<{
    id: string;
    score: number;
  } | null>(null);
  const tsunamiAlertRef = useRef(false);
  const [trackUi, setTrackUi] = useState<{
    kind: FitKind | null;
    holdUntil: number;
  }>({ kind: null, holdUntil: 0 });
  const requestFit = (kind: FitKind, minX: number, maxX: number, minY: number, maxY: number, zoomOutOnly = false): boolean => {
    const now = performance.now();
    const prio = FIT_PRIO[kind];;
    if (now < manualHoldRef.current && prio < FIT_PRIO.EEW)
      return false;
    if (tsunamiAlertRef.current && kind === 'SHAKE')
      return false;
    const last = lastFitRef.current;
    if (now - last.at < FIT_PRIORITY_WINDOW_MS && (prio < last.prio || (prio === last.prio && kind !== last.kind)))
      return false;
    const target = computeFit(minX, maxX, minY, maxY);
    if (zoomOutOnly && target.z >= view.current.zoom - 0.01)
      return false;
    camRef.current.hasGoal = false;
    if (latest.current.animateFit)
      setGoal(target.z, target.c);
    else
      latest.current.onFit(target.z, target.c);
    lastFitRef.current = { prio, kind, at: now };
    setTrackUi({ kind, holdUntil: manualHoldRef.current });
    return true;
  };
  const idleKey = `${idleQuake?.id ?? ''}|${areaIntensities ? Object.keys(areaIntensities).sort().join('|') : ''}`;
  const idleKeyRef = useRef(idleKey);
  idleKeyRef.current = idleKey;
  const fitIdleArea = (): void => {
    if (!autoFit || latest.current.quakes.length > 0 || latest.current.shakeBoxes.length > 0)
      return;
    if (tsunamiAlertRef.current)
      return;
    const q = idleRef.current;
    const keys = idleKeyRef.current.split('|').slice(1).filter(Boolean);
    const pts: Point[] = [];
    if (q) {
      const e = latLonToSvg(q.latitudeDeg, q.longitudeDeg);
      const r = ((IDLE_ZOOM_KM * 1000) / Math.cos((q.latitudeDeg * Math.PI) / 180)) * SCALE;
      pts.push({ x: e.x - r, y: e.y - r }, { x: e.x + r, y: e.y + r });
    }
    const finish = (extra: Point[]) => {
      const all = [...pts, ...extra];
      if (all.length === 0)
        return;
      const ok = requestFit('LAST', Math.min(...all.map((p) => p.x)), Math.max(...all.map((p) => p.x)), Math.min(...all.map((p) => p.y)), Math.max(...all.map((p) => p.y)));
      if (!ok)
        window.setTimeout(() => fitIdleArea(), FIT_PRIORITY_WINDOW_MS + 500);
    };
    if (keys.length === 0) {
      finish([]);
      return;
    }
    const names = new Set(keys);
    loadAreaLevel(0).then((feats) => {
      const extra: Point[] = [];
      for (const f of feats) {
        if (!names.has(f.name))
          continue;
        extra.push({ x: f.b[0], y: f.b[1] }, { x: f.b[2], y: f.b[3] });
      }
      finish(extra);
    }).catch(() => finish([]));
  };
  const quakesFrame = (qs: QuakeOverlay[]) => {
    let best: QuakeOverlay | null = null;
    for (const q of qs)
      if (!best || (q.maxIntensityValue ?? 0) > (best.maxIntensityValue ?? 0))
        best = q;
    if (!best)
      return null;
    const e = latLonToSvg(best.latDeg, best.lonDeg);
    const rKm = Math.min(Math.max(best.sRadiusKm ?? 0, best.pRadiusKm ?? 0), FIT_RADIUS_CAP_KM);
    const rSvg = ((rKm * 1000) / Math.cos((best.latDeg * Math.PI) / 180)) * SCALE;
    const pts: Point[] = [{ x: e.x - rSvg, y: e.y - rSvg }, { x: e.x + rSvg, y: e.y + rSvg }];
    const near = rSvg * 1.2;
    best.stations.forEach((st) => {
      const p = latLonToSvg(st.latitudeDeg, st.longitudeDeg);
      if (Math.abs(p.x - e.x) <= near && Math.abs(p.y - e.y) <= near)
        pts.push(p);
    });
    return {
      minX: Math.min(...pts.map((p) => p.x)), maxX: Math.max(...pts.map((p) => p.x)),
      minY: Math.min(...pts.map((p) => p.y)), maxY: Math.max(...pts.map((p) => p.y)),
      quake: best,
    };
  };
  const boxesFrame = (boxes: ShakeBox[]) => {
    if (boxes.length === 0)
      return null;
    const xs: number[] = [], ys: number[] = [];
    boxes.forEach((b) => {
      const tl = latLonToSvg(b.latMax, b.lonMin);
      const br = latLonToSvg(b.latMin, b.lonMax);
      xs.push(tl.x, br.x);
      ys.push(tl.y, br.y);
    });
    return { minX: Math.min(...xs), maxX: Math.max(...xs), minY: Math.min(...ys), maxY: Math.max(...ys) };
  };
  const tsunamiFrame = async (prefs: string[]) => {
    const feats = await loadAreaLevel(0).catch(() => null);
    if (!feats)
      return null;
    const xs: number[] = [], ys: number[] = [];
    for (const f of feats) {
      if (!prefs.includes(f.pref))
        continue;
      xs.push(f.b[0], f.b[2]);
      ys.push(f.b[1], f.b[3]);
    }
    if (xs.length === 0)
      return null;
    return { minX: Math.min(...xs), maxX: Math.max(...xs), minY: Math.min(...ys), maxY: Math.max(...ys) };
  };
  useEffect(() => {
    if (fitToken === 0 || (autoFit && selectPoints(cameraPoints).length > 0))
      return;
    const qs = latest.current.quakes;
    if (qs.length === 0)
      return;
    const f = quakesFrame(qs);
    if (!f)
      return;
    const score = f.quake.maxIntensityValue ?? 0;
    const id = f.quake.id ?? `${f.quake.latDeg},${f.quake.lonDeg}`;
    if (tsunamiAlertRef.current && score < SMALL_QUAKE_MAX)
      return;
    const tr = trackedRef.current;
    if (tr && tr.id !== id && score < tr.score + 0.5 && qs.some((q) => (q.id ?? `${q.latDeg},${q.lonDeg}`) === tr.id))
      return;
    if (requestFit('EEW', f.minX, f.maxX, f.minY, f.maxY))
      trackedRef.current = { id, score };
  }, [fitToken]);
  useEffect(() => {
    if (!focusEventId)
      return;
    const q = latest.current.quakes.find((x) => x.id === focusEventId);
    if (!q)
      return;
    const f = quakesFrame([q]);
    if (!f)
      return;
    if (requestFit('EEW', f.minX, f.maxX, f.minY, f.maxY))
      trackedRef.current = { id: focusEventId, score: q.maxIntensityValue ?? 0 };
  }, [focusEventId]);
  const firstFlyRef = useRef(true);
  // 履歴で地震を選んだら、その震源付近へ移動する (優先度に関係なく移動し、手動操作の保留も解除する)
  useEffect(() => {
    if (!flyTo || !Number.isFinite(flyTo.lat) || !Number.isFinite(flyTo.lon))
      return;
    // 移動中・移動後しばらくは、全国表示などの自動の表示切り替えで上書きされないよう保留する
    manualHoldRef.current = performance.now() + FIT_MANUAL_HOLD_MS;
    setTrackUi((u) => ({ ...u, holdUntil: manualHoldRef.current }));
    const p = latLonToSvg(flyTo.lat, flyTo.lon);
    const v = view.current;
    const c = clampCenterToJapan(p, v.size.w / (v.s0 * Math.pow(2, FLY_TO_ZOOM - 7)), v.size.h / (v.s0 * Math.pow(2, FLY_TO_ZOOM - 7)));
    // 起動直後の初回は、アニメーションなしで即座に震源へ移動する。2回目以降はなめらかに移動する
    if (firstFlyRef.current) {
      firstFlyRef.current = false;
      latest.current.onFit(FLY_TO_ZOOM, c);
      cancelAnim();
      return;
    }
    setGoal(FLY_TO_ZOOM, c);
  }, [flyTo]);
  useEffect(() => {
    if (shakeFitToken === 0 || autoFit)
      return;
    const f = boxesFrame(latest.current.shakeBoxes);
    if (f)
      requestFit('SHAKE', f.minX, f.maxX, f.minY, f.maxY);
  }, [shakeFitToken]);
  useEffect(() => {
    tsunamiAlertRef.current = !!tsunamiCoasts && Object.values(tsunamiCoasts).some((r) => r >= 2);
  }, [tsunamiCoasts]);
  const prevTsunamiPrefsRef = useRef<Set<string>>(new Set());
  useEffect(() => {
    if (!autoFit)
      return;
    const prefs = tsunamiCoasts ? Object.keys(tsunamiCoasts) : [];
    const prev = prevTsunamiPrefsRef.current;
    const added = prefs.filter((p) => !prev.has(p));
    prevTsunamiPrefsRef.current = new Set(prefs);
    if (added.length === 0)
      return;
    const maxRank = Math.max(...prefs.map((p) => tsunamiCoasts![p]));
    const kind: FitKind = maxRank >= 2 ? 'TSUNAMI_ALERT' : 'TSUNAMI_LOW';
    let alive = true;
    let retryTimer = 0;
    const tryFit = () => {
      tsunamiFrame(prefs).then((f) => {
        if (!alive || !f)
          return;
        const ok = requestFit(kind, f.minX, f.maxX, f.minY, f.maxY);
        if (!ok && !retryTimer) {
          // クリーンアップ後（alive=false）に発火して古い津波範囲へ fit しない（CODE-010）
          retryTimer = guardedTimeout(() => alive, () => {
            const now = prevTsunamiPrefsRef.current;
            if (now.size === prefs.length && prefs.every((p) => now.has(p)))
              tryFit();
          }, FIT_PRIORITY_WINDOW_MS + 500);
        }
      }).catch(() => { });
    };
    tryFit();
    return () => { alive = false; if (retryTimer)
      window.clearTimeout(retryTimer); };
  }, [tsunamiCoasts, autoFit]);
  useEffect(() => {
    if (homeToken === 0 || !autoFit || engagedRef.current)
      return;
    if (tsunamiCoasts && Object.keys(tsunamiCoasts).length > 0)
      return;
    if (idleRef.current || idleKeyRef.current.split('|').slice(1).some(Boolean)) {
      fitIdleArea();
      return;
    }
    const rect = {
      minX: JAPAN_CENTER.x - JAPAN_BOX.width / 2, maxX: JAPAN_CENTER.x + JAPAN_BOX.width / 2,
      minY: JAPAN_CENTER.y - JAPAN_BOX.height / 2, maxY: JAPAN_CENTER.y + JAPAN_BOX.height / 2,
    };
    if (requestFit('HOME', rect.minX, rect.maxX, rect.minY, rect.maxY)) {
      trackedRef.current = null;
      return;
    }
    const t = window.setTimeout(() => {
      if (latest.current.quakes.length === 0 && requestFit('HOME', rect.minX, rect.maxX, rect.minY, rect.maxY))
        trackedRef.current = null;
    }, FIT_PRIORITY_WINDOW_MS + 500);
    return () => window.clearTimeout(t);
  }, [homeToken]);
  useEffect(() => {
    const was = prevShakeRef.current;
    prevShakeRef.current = shakeBoxes.length > 0;
    if (autoFit || !was || shakeBoxes.length > 0)
      return;
    manualHoldRef.current = 0;
    lastFitRef.current = { prio: -1, kind: null, at: 0 };
    const tid = trackedRef.current?.id ?? focusEventId ?? null;
    const q = latest.current.quakes.find((x) => (x.id ?? null) === tid) ?? latest.current.quakes[0] ?? null;
    const f = q ? quakesFrame([q]) : null;
    if (f) {
      if (requestFit('EEW', f.minX, f.maxX, f.minY, f.maxY))
        trackedRef.current = { id: q.id ?? `${q.latDeg},${q.lonDeg}`, score: q.maxIntensityValue ?? 0 };
    }
    else {
      fitIdleArea();
    }
  }, [shakeBoxes.length]);
  useEffect(() => {
    if (!newQuakeInfo || !autoFit)
      return;
    if (!Number.isFinite(newQuakeInfo.lat) || !Number.isFinite(newQuakeInfo.lon))
      return;
    if (tsunamiAlertRef.current || latest.current.quakes.length > 0 || latest.current.shakeBoxes.length > 0)
      return;
    const km = Number.isFinite(newQuakeInfo.mj) ? Math.min(Math.max(newQuakeInfo.mj * 25, 60), 250) : 80;
    const e = latLonToSvg(newQuakeInfo.lat, newQuakeInfo.lon);
    const r = ((km * 1000) / Math.cos((newQuakeInfo.lat * Math.PI) / 180)) * SCALE;
    requestFit('QUAKE_INFO', e.x - r, e.x + r, e.y - r, e.y + r);
  }, [newQuakeInfo]);
  useEffect(() => {
    if (!idleQuake)
      return;
    fitIdleArea();
  }, [idleQuake?.id]);
  useEffect(() => {
    fitIdleArea();
  }, [idleKey]);
  // 震源のX (地図キャンバス上に描く。震度の四角より上に出すため)
  const epicenters = quakes
    .filter((q) => !q.wavesEnded)
    .map((q) => {
      const p = latLonToSvg(q.latDeg, q.lonDeg);
      return { x: p.x, y: p.y, label: Number.isFinite(q.maxIntensityValue) && (q.maxIntensityValue as number) > 0 ? intensityLabel(q.maxIntensityValue as number) : undefined };
    });
  const view = useRef({ zoom, center, s0, s, vx, vy, size });
  view.current = { zoom, center, s0, s, vx, vy, size };
  const camRef = useRef(createCamera({ x: center.x, y: center.y, k: s }));
  const engagedRef = useRef(false); // 検出点を追った後、全体表示に戻すまで true
  const camInput = useRef({ cameraPoints, eewActive, animateFit });
  useLayoutEffect(() => {
    camInput.current = { cameraPoints, eewActive, animateFit };
  });
  const requestRef = useRef<() => void>(() => { });
  useLayoutEffect(() => {
    requestRef.current = () => {
      const t = performance.now();
      if (t < manualHoldRef.current || tsunamiAlertRef.current)
        return;
      const pts = selectPoints(camInput.current.cameraPoints).map((p) => latLonToSvg(p.lat, p.lon));
      if (pts.length === 0 && !engagedRef.current)
        return;
      const v = view.current;
      const cam = camRef.current;
      cam.now = { x: v.center.x, y: v.center.y, k: v.s };
      const wentHome = fit(cam, pts, v.size, { ...JAPAN_CENTER, width: JAPAN_BOX.width, height: JAPAN_BOX.height }, camInput.current.eewActive, t);
      if (pts.length > 0)
        engagedRef.current = true;
      else if (wentHome)
        engagedRef.current = false;
      if (cam.hasGoal)
        cancelAnim();
    };
  });
  useEffect(() => {
    if (autoFit)
      requestRef.current();
  }, [autoFit, cameraPoints, fitToken]);
  useEffect(() => {
    if (!autoFit)
      return;
    const timer = window.setInterval(() => requestRef.current(), CAMERA.PERIOD_MS);
    let raf = 0;
    let last = performance.now();
    const tick = (t: number) => {
      const dt = Math.min(0.1, Math.max(0, (t - last) / 1000));
      last = t;
      const cam = camRef.current;
      if (t < manualHoldRef.current)
        cam.hasGoal = false;
      if (cam.hasGoal) {
        const v = view.current;
        cam.now = { x: v.center.x, y: v.center.y, k: v.s };
        if (camInput.current.animateFit)
          step(cam, dt);
        else {
          cam.now = { ...cam.goal };
          cam.hasGoal = false;
        }
        const z = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, 7 + Math.log2(cam.now.k / v.s0)));
        const k = v.s0 * Math.pow(2, z - 7);
        latest.current.onFit(z, clampCenterToJapan(cam.now, v.size.w / k, v.size.h / k));
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => {
      window.clearInterval(timer);
      cancelAnimationFrame(raf);
      camRef.current.hasGoal = false;
    };
  }, [autoFit]);
  // ホイール操作は1フレームに1回だけ反映する (イベントごとに App 全体を再描画すると遅くなるため)
  const wheelRef = useRef({ dy: 0, px: 0, py: 0, raf: 0 });
  useEffect(() => () => {
    if (wheelRef.current.raf)
      cancelAnimationFrame(wheelRef.current.raf);
  }, []);
  const applyWheel = () => {
    const w = wheelRef.current;
    w.raf = 0;
    const dy = w.dy;
    w.dy = 0;
    if (dy === 0)
      return;
    const v = view.current;
    const z2 = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, v.zoom - dy * 0.0022));
    if (z2 === v.zoom)
      return;
    const px = w.px, py = w.py;
    const wx = v.vx + px / v.s, wy = v.vy + py / v.s;
    const s2 = v.s0 * Math.pow(2, z2 - 7);
    onFit(z2, clampCenterToJapan({ x: wx - (px - v.size.w / 2) / s2, y: wy - (py - v.size.h / 2) / s2 }, v.size.w / s2, v.size.h / s2));
  };
  const onWheel = (e: React.WheelEvent) => {
    cancelAnim();
    manualHoldRef.current = performance.now() + FIT_MANUAL_HOLD_MS;
    setTrackUi((u) => ({ ...u, holdUntil: manualHoldRef.current }));
    const r = e.currentTarget.getBoundingClientRect();
    const w = wheelRef.current;
    w.dy += e.deltaY;
    w.px = e.clientX - r.left;
    w.py = e.clientY - r.top;
    if (!w.raf)
      w.raf = requestAnimationFrame(applyWheel);
  };
  // 指2本のピンチ操作 (スマホ): ピンチ開始時の地図の状態を基準に、2本の指の中点が動かないよう拡大縮小する
  const pointers = useRef(new Map<number, {
    x: number;
    y: number;
  }>());
  const pinchRef = useRef<{
    dist: number;
    zoom: number;
    wx: number;
    wy: number;
    s0: number;
    raf: number;
    target: {
      z: number;
      c: Point;
    } | null;
  } | null>(null);
  useEffect(() => () => {
    if (pinchRef.current?.raf)
      cancelAnimationFrame(pinchRef.current.raf);
  }, []);
  const holdManual = () => {
    manualHoldRef.current = performance.now() + FIT_MANUAL_HOLD_MS;
    setTrackUi((u) => ({ ...u, holdUntil: manualHoldRef.current }));
  };
  const onDown = (e: React.PointerEvent) => {
    cancelAnim();
    e.currentTarget.setPointerCapture(e.pointerId);
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.current.size === 1) {
      drag.current = { sx: e.clientX, sy: e.clientY, c: center };
      setDragging(true);
    }
    else if (pointers.current.size === 2) {
      const [a, b] = [...pointers.current.values()];
      const r = e.currentTarget.getBoundingClientRect();
      const v = view.current;
      const mx = (a.x + b.x) / 2 - r.left, my = (a.y + b.y) / 2 - r.top;
      drag.current = null;
      pinchRef.current = { dist: Math.max(Math.hypot(a.x - b.x, a.y - b.y), 1), zoom: v.zoom, wx: v.vx + mx / v.s, wy: v.vy + my / v.s, s0: v.s0, raf: 0, target: null };
      setDragging(true);
    }
  };
  const applyPinch = () => {
    const pc = pinchRef.current;
    if (!pc)
      return;
    pc.raf = 0;
    const t = pc.target;
    if (t)
      onFit(t.z, t.c);
  };
  const onMove = (e: React.PointerEvent) => {
    if (pointers.current.has(e.pointerId))
      pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const pc = pinchRef.current;
    if (pc && pointers.current.size >= 2) {
      const [a, b] = [...pointers.current.values()];
      const r = e.currentTarget.getBoundingClientRect();
      const mx = (a.x + b.x) / 2 - r.left, my = (a.y + b.y) / 2 - r.top;
      const z2 = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, pc.zoom + Math.log2(Math.max(Math.hypot(a.x - b.x, a.y - b.y), 1) / pc.dist)));
      const s2 = pc.s0 * Math.pow(2, z2 - 7);
      const v = view.current;
      holdManual();
      pc.target = { z: z2, c: clampCenterToJapan({ x: pc.wx - (mx - v.size.w / 2) / s2, y: pc.wy - (my - v.size.h / 2) / s2 }, v.size.w / s2, v.size.h / s2) };
      if (!pc.raf)
        pc.raf = requestAnimationFrame(applyPinch);
      return;
    }
    const d = drag.current;
    if (!d)
      return;
    holdManual();
    onCenterChange(clampCenterToJapan({ x: d.c.x - (e.clientX - d.sx) / s, y: d.c.y - (e.clientY - d.sy) / s }, vw, vh));
  };
  const onUp = (e: React.PointerEvent) => {
    pointers.current.delete(e.pointerId);
    if (pointers.current.size >= 2)
      return;
    if (pinchRef.current) {
      if (pinchRef.current.raf)
        cancelAnimationFrame(pinchRef.current.raf);
      pinchRef.current = null;
    }
    const rest = [...pointers.current.values()][0];
    if (rest) {
      // ピンチの片方の指を離したら、残った指でそのままドラッグを続ける
      drag.current = { sx: rest.x, sy: rest.y, c: view.current.center };
      return;
    }
    drag.current = null;
    setDragging(false);
  };
  const [, setTick] = useState(0);
  const holdLeftSec = Math.max(0, Math.ceil((trackUi.holdUntil - performance.now()) / 1000));
  useEffect(() => {
    if (holdLeftSec <= 0)
      return;
    const t = window.setInterval(() => setTick((v) => v + 1), 1000);
    return () => window.clearInterval(t);
  }, [holdLeftSec]);
  return (<div ref={wrapRef} className="map-view" onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp} onWheel={onWheel}>
   <div role="img" aria-label={ariaLabel} className="map-canvas-wrap"><MapCanvas width={size.w} height={size.h} vx={vx} vy={vy} vw={vw} vh={vh} s={s} dots={kyoshinDots} oceanDots={oceanDots} dragging={dragging} highlightPrefs={highlightPrefs} areaIntensities={areaIntensities} forecastAreas={forecastAreas} tsunamiCoasts={tsunamiCoasts} epicenters={epicenters} onReady={onMapReady}/></div>
   {weather && <WeatherLayers weather={weather} amedasMode={amedasMode} opacity={weatherOpacity} view={{ vx, vy, vw, vh, s }} size={size}/>}
   {forecastSynthesized && forecastAreas && Object.keys(forecastAreas).length > 0 && (<div className="map-legend map-legend--estimate" aria-label="地域別予測震度の注記">
     <span className="map-legend-title">地域別予測震度</span>
     <span className="map-legend-item">{FORECAST_SYNTH_LABEL}</span>
   </div>)}
   {quakes.some((q) => q.estimated) && (<div className="map-legend map-legend--estimate" aria-label="独自推定の凡例">
     <span className="map-legend-title">P/S波の円</span>
     <span className="map-legend-item">{LOCAL_ESTIMATE_LABEL}</span>
   </div>)}
   {tsunamiCoasts && Object.keys(tsunamiCoasts).length > 0 && (<div className="map-legend map-legend--tsunami" aria-label="津波警報の凡例">
     <span className="map-legend-title">津波</span>
     {[...new Set(Object.values(tsunamiCoasts))].sort((a, b) => b - a).map((rank) => {
        const c = TSUNAMI_LEGEND[rank];
        return c ? (<span key={rank} className="map-legend-item" style={badgeStyle(c)}>{c.label}</span>) : null;
      })}
    </div>)}
   {areaIntensities && Object.keys(areaIntensities).length > 0 && (<div className="map-legend" aria-label="震度分布の凡例">
     <span className="map-legend-title">震度分布</span>
     {[...new Set(Object.values(areaIntensities))].sort((a, b) => b - a).map((scale) => {
        const label = intensityLabel(scale / 10);
        const c = INTENSITY_COLORS[label];
        return c ? (<span key={scale} className="map-legend-item" style={badgeStyle(c)}>{label}</span>) : null;
      })}
    </div>)}

   <svg className="map-markers" width={size.w} height={size.h}>
    
    {[...shakeBoxes].reverse().map((b) => {
      const tl = toPx(latLonToSvg(b.latMax, b.lonMin));
      const br = toPx(latLonToSvg(b.latMin, b.lonMax));
      const tone = boxTone(b.maxValue);
      const strong = b.levelTriggered || b.maxValue >= 4.5;
      const w = br.x - tl.x;
      const h = br.y - tl.y;
      return (<g key={b.id}>
       {b.cells.length > 1 && b.cells.map((c) => {
          const ctl = toPx(latLonToSvg(c.latMax, c.lonMin));
          const cbr = toPx(latLonToSvg(c.latMin, c.lonMax));
          const ct = boxTone(c.maxValue);
          return (<rect key={`${c.ix},${c.iy}`} x={ctl.x} y={ctl.y} width={cbr.x - ctl.x} height={cbr.y - ctl.y} fill={ct.bg} fillOpacity={0.14} stroke="none"/>);
        })}
       <rect x={tl.x} y={tl.y} width={w} height={h} fill="none" stroke={casing(tone)} strokeOpacity={0.35} strokeWidth={strong ? 3.5 : 2.5}/>
       <rect x={tl.x} y={tl.y} width={w} height={h} fill={tone.bg} fillOpacity={b.cells.length > 1 ? 0 : 0.12} stroke={tone.bg} strokeWidth={strong ? 2 : 1.5}/>
      </g>);
    })}
    
    {[...labelPlacements].reverse().map((p) => {
      const { b, tone, tl, x, ly, w1, w2, shifted } = p;
      return (<g key={`label-${b.id}`}>
       {shifted && <line x1={tl.x} y1={tl.y} x2={x} y2={ly + BADGE_H} stroke={casing(tone)} strokeOpacity={0.7} strokeWidth={1}/>}
       <rect x={x} y={ly} width={w1} height={BADGE_H} fill={tone.bg} stroke={casing(tone)} strokeOpacity={0.6} strokeWidth={1}/>
       <text x={x + 7} y={ly + 18} fontSize={15} fontWeight={700} fill={tone.fg}>{`震度${tone.label}`}</text>
       <rect x={x + w1} y={ly} width={w2} height={BADGE_H} fill="#000000" fillOpacity={0.78}/>
       <text x={x + w1 + 7} y={ly + 18} fontSize={14} fill="#FFFFFF">{boxDetail(p.b)}</text>
      </g>);
    })}
    {quakes.map((quake, qi) => {
      return (<g key={`quake-${qi}`}>
      {quake.faultLine && quake.faultLine.length > 1 && (<polyline points={quake.faultLine.map(([la, lo]) => { const p = toPx(latLonToSvg(la, lo)); return `${p.x},${p.y}`; }).join(' ')} fill="none" stroke="#FF2800" strokeOpacity={0.55} strokeWidth={Math.max(14, 110 * 1000 * SCALE * s / Math.cos((35 * Math.PI) / 180))} strokeLinecap="round" strokeLinejoin="round"/>)}
      {quake.sRadiusKm !== null && (<polygon points={wavePoints(quake.latDeg, quake.lonDeg, quake.sRadiusKm)} fill="#FF2800" fillOpacity={tsunamiOn ? 0 : 0.04} stroke="#FF2800" strokeOpacity={tsunamiOn ? 0.55 : 1} strokeWidth={tsunamiOn ? 1.5 : 2.5}/>)}
      {quake.pRadiusKm !== null && (<polygon points={wavePoints(quake.latDeg, quake.lonDeg, quake.pRadiusKm)} fill="none" stroke="#00AAFF" strokeOpacity={tsunamiOn ? 0.5 : 1} strokeWidth={1.2}/>)}
      {quake.stations.map((st) => {
          const t = quake.elapsedSec ?? null;
          let value = st.observedIntensityValue;
          if (t !== null) {
            const onset = st.sArrivalSec ?? 0;
            if (t < onset)
              return null;
            const span = Math.max((st.peakSec ?? onset + 8) - onset, 8);
            const f = Math.min(1, (t - onset) / span);
            value = st.observedIntensityValue * f * f * (3 - 2 * f);
            if (value < 0.5)
              return null;
          }
          if (!Number.isFinite(value))
            return null;
          const p = toPx(latLonToSvg(st.latitudeDeg, st.longitudeDeg));
          if (p.x < -50 || p.x > size.w + 50 || p.y < -50 || p.y > size.h + 50)
            return null;
          const label = intensityLabel(value);
          const d = label === '7' ? 12 : 8;
          return (<circle key={st.id} cx={p.x} cy={p.y} r={d / 2} fill={INTENSITY_COLORS[label]?.bg ?? '#888'} stroke="#FFFFFF" strokeWidth={1}/>);
        })}
      
     </g>);
    })}
   </svg>
  </div>);
}
