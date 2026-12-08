import { useEffect, useMemo, useRef, useState } from 'react';
import { bestAvailable, levelFor, loadLevel } from '../map/vectorMap';
import { areaLevelFor, bestAreaAvailable, loadAreaLevel } from '../map/areaMap';
import { coastPath, loadCoast } from '../map/coastMap';
import { loadWorld, worldAvailable } from '../map/worldMap';
import { latLonToSvg } from '../map/projection';
import { INTENSITY_COLORS, intensityLabel } from '../constants/colors';
import { kyoshinColor } from '../data/kyoshinSource';
export interface Dot {
  id: string;
  latitudeDeg: number;
  longitudeDeg: number;
  value: number;
}
export interface OceanDot {
  id: string;
  latitudeDeg: number;
  longitudeDeg: number;
}
interface Props {
  width: number;
  height: number;
  vx: number;
  vy: number;
  vw: number;
  vh: number;
  s: number;
  dots: Dot[];
  oceanDots?: OceanDot[];
  dragging: boolean;
  highlightPrefs?: string[];
  areaIntensities?: Record<string, number>;
  forecastAreas?: Record<string, number>;
  tsunamiCoasts?: Record<string, number>;
  epicenters?: { x: number; y: number; label?: string }[];
  onReady?: (ok: boolean) => void;
}
const TSUNAMI_COAST_COLORS: Record<number, string> = { 3: '#C800FF', 2: '#FF2800', 1: '#FFE600', 0: '#0090FF' };
function shortIntensityLabel(v: number): string {
  if (v >= 6.5)
    return '7';
  if (v >= 6.0)
    return '6+';
  if (v >= 5.5)
    return '6-';
  if (v >= 5.0)
    return '5+';
  if (v >= 4.5)
    return '5-';
  if (v >= 3.5)
    return '4';
  if (v >= 2.5)
    return '3';
  if (v >= 1.5)
    return '2';
  return '1';
}
function badgeTextColor(color: string): string {
  const m = color.match(/\d+(\.\d+)?/g);
  if (!m || m.length < 3)
    return '#ffffff';
  const lum = 0.299 * Number(m[0]) + 0.587 * Number(m[1]) + 0.114 * Number(m[2]);
  return lum > 150 ? '#1a1a1a' : '#ffffff';
}
function themeColors(cv: HTMLCanvasElement) {
  const st = getComputedStyle(cv);
  const get = (name: string, fallback: string) => st.getPropertyValue(name).trim() || fallback;
  return { land: get('--land', '#ffffff'), landLine: get('--land-line', '#b3c0cf'), bg: get('--bg', '#0b0f1e') };
}
export function MapCanvas({ width, height, vx, vy, vw, vh, s, dots, oceanDots = [], dragging, highlightPrefs = [], areaIntensities, forecastAreas, tsunamiCoasts, epicenters = [], onReady }: Props) {
  const ref = useRef<HTMLCanvasElement>(null);
  const [ver, setVer] = useState(0);
  // コールバックは ref 経由で呼ぶ（effect の依存配列に入れて地図の読み込みをやり直さないため。CODE-011）
  const onReadyRef = useRef(onReady);
  useEffect(() => { onReadyRef.current = onReady; });
  const want = levelFor(s);
  const lvl = dragging ? Math.max(0, want - 1) : want;
  const areaWant = areaLevelFor(s);
  // ドラッグ中も詳細な地域データを使う (粗い地域データに切り替えると海岸線がギザギザになるため)
  const areaLvl = areaWant;
  const prepared = useMemo(() => dots.map((d) => {
    const p = latLonToSvg(d.latitudeDeg, d.longitudeDeg);
    return { x: p.x, y: p.y, value: d.value, active: d.value >= 0.5, color: kyoshinColor(d.value) };
  }), [dots]);
  const preparedOcean = useMemo(() => oceanDots.map((d) => {
    const p = latLonToSvg(d.latitudeDeg, d.longitudeDeg);
    return { x: p.x, y: p.y };
  }), [oceanDots]);
  useEffect(() => {
    let alive = true;
    // 県の境界と地域データの両方が読み終わり、最初の描画まで済んでから「準備完了」とする
    // 起動時に全ての詳細な地図データ (県境・地域) を先に読み込んでおく。読み込み後の操作を止めないため
    const allLevels = [0, 1, 2, 3].map((i) => loadLevel(i));
    const allAreas = [0, 1, 2].map((i) => loadAreaLevel(i));
    Promise.all([...allLevels, ...allAreas, loadWorld()]).then(() => {
      if (!alive)
        return;
      setVer((v) => v + 1);
      requestAnimationFrame(() => requestAnimationFrame(() => {
        if (alive)
          onReadyRef.current?.(true);
      }));
    }).catch(() => { if (alive) onReadyRef.current?.(false); });
    loadLevel(want).then(() => { if (alive)
      setVer((v) => v + 1); }).catch(() => { });
    loadAreaLevel(areaWant).then(() => { if (alive)
      setVer((v) => v + 1); }).catch(() => { });
    return () => { alive = false; };
  }, [want, areaWant]);
  const hasTsunamiCoasts = !!tsunamiCoasts && Object.keys(tsunamiCoasts).length > 0;
  useEffect(() => {
    if (!hasTsunamiCoasts)
      return;
    let alive = true;
    loadCoast().then(() => { if (alive)
      setVer((v) => v + 1); }).catch(() => { });
    return () => { alive = false; };
  }, [hasTsunamiCoasts]);
  useEffect(() => {
    const id = requestAnimationFrame(() => {
      const cv = ref.current;
      if (!cv)
        return;
      const dpr = window.devicePixelRatio || 1;
      const w = Math.round(width * dpr), h = Math.round(height * dpr);
      if (cv.width !== w || cv.height !== h) {
        cv.width = w;
        cv.height = h;
      }
      const ctx = cv.getContext('2d');
      if (!ctx)
        return;
      const theme = themeColors(cv);
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, cv.width, cv.height);
      const areas = bestAreaAvailable(areaLvl);
      ctx.setTransform(dpr * s, 0, 0, dpr * s, -vx * s * dpr, -vy * s * dpr);
      ctx.lineJoin = 'round';
      // 世界の国境 (海外) を日本の地図の下に細い線で描く
      const world = worldAvailable();
      if (world) {
        ctx.strokeStyle = '#3d5068';
        ctx.lineWidth = 0.8 / s;
        for (const w of world) {
          const b = w.b;
          if (b[2] < vx || b[0] > vx + vw || b[3] < vy || b[1] > vy + vh)
            continue;
          ctx.stroke(w.path);
        }
      }
      if (areas) {
        for (const f of areas) {
          const b = f.b;
          if (b[2] < vx || b[0] > vx + vw || b[3] < vy || b[1] > vy + vh)
            continue;
          const fScale = forecastAreas?.[f.name];
          const scale = areaIntensities?.[f.name];
          if (fScale !== undefined) {
            ctx.fillStyle = INTENSITY_COLORS[intensityLabel(fScale / 10)]?.bg ?? theme.land;
            ctx.globalAlpha = 0.88;
          }
          else if (scale !== undefined) {
            ctx.fillStyle = INTENSITY_COLORS[intensityLabel(scale / 10)]?.bg ?? theme.land;
            ctx.globalAlpha = 0.9;
          }
          else {
            ctx.fillStyle = theme.land;
            ctx.globalAlpha = 1;
          }
          ctx.fill(f.path, 'evenodd');
        }
        ctx.globalAlpha = 1;
        ctx.strokeStyle = theme.landLine;
        ctx.lineWidth = 0.7 / s;
        for (const f of areas) {
          const b = f.b;
          if (b[2] < vx || b[0] > vx + vw || b[3] < vy || b[1] > vy + vh)
            continue;
          if (highlightPrefs.includes(f.pref)) {
            ctx.strokeStyle = '#ffeb3b';
            ctx.lineWidth = 1.6 / s;
            ctx.stroke(f.path);
            ctx.strokeStyle = theme.landLine;
            ctx.lineWidth = 0.7 / s;
          }
          else {
            ctx.stroke(f.path);
          }
        }
      }
      else {
        const feats = bestAvailable(lvl);
        if (feats) {
          ctx.fillStyle = theme.land;
          ctx.strokeStyle = theme.landLine;
          ctx.lineWidth = 0.8 / s;
          for (const f of feats) {
            const b = f.b;
            if (b[2] < vx || b[0] > vx + vw || b[3] < vy || b[1] > vy + vh)
              continue;
            ctx.fill(f.path, 'evenodd');
            ctx.stroke(f.path);
          }
        }
      }
      // 強震モニターの点: 地図の上・震源とスクエアの下に描く
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      // 海底地震津波観測網 (S-net / DONET / N-net / 相模湾): 機能は未実装のため、灰色の縁取りだけの丸。強震モニターの点より下に描く
      ctx.lineWidth = 1;
      ctx.strokeStyle = '#9aa0a6';
      ctx.globalAlpha = hasTsunamiCoasts ? 0.35 : 0.85;
      for (const d of preparedOcean) {
        const x = (d.x - vx) * s, y = (d.y - vy) * s;
        if (x < -6 || y < -6 || x > width + 6 || y > height + 6)
          continue;
        ctx.beginPath();
        ctx.arc(x, y, 2.6, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
      ctx.lineWidth = 1;
      ctx.strokeStyle = '#ffffff';
      for (const d of prepared) {
        const x = (d.x - vx) * s, y = (d.y - vy) * s;
        if (x < -6 || y < -6 || x > width + 6 || y > height + 6)
          continue;
        // 強震モニターの観測点: 通常は小さく控えめに、揺れを検知した点だけ大きく縁取りする
        ctx.globalAlpha = d.active ? 1 : hasTsunamiCoasts ? 0.3 : 0.7;
        ctx.fillStyle = d.color;
        ctx.beginPath();
        ctx.arc(x, y, d.active ? 4.5 : 2.2, 0, Math.PI * 2);
        ctx.fill();
        if (d.active) {
          ctx.lineWidth = 1.2;
          ctx.stroke();
        }
      }
      ctx.globalAlpha = 1;
      const labelMin = s >= 5 ? 0.5 : s >= 2.5 ? 1.5 : 3.5;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = 'bold 8.5px "BIZ UDPGothic", "Yu Gothic UI", sans-serif';
      for (const d of prepared) {
        if (d.value < labelMin)
          continue;
        const x = (d.x - vx) * s, y = (d.y - vy) * s;
        if (x < -12 || y < -12 || x > width + 12 || y > height + 12)
          continue;
        ctx.globalAlpha = 1;
        ctx.fillStyle = d.color;
        ctx.beginPath();
        ctx.arc(x, y, 9.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.lineWidth = 1.2;
        ctx.strokeStyle = '#ffffff';
        ctx.stroke();
        ctx.fillStyle = badgeTextColor(d.color);
        ctx.fillText(shortIntensityLabel(d.value), x, y + 0.5);
      }
      ctx.globalAlpha = 1;
      // 震源のX (震度の四角より下に描く)
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      for (const e of epicenters) {
        const x = (e.x - vx) * s, y = (e.y - vy) * s;
        if (x < -30 || y < -30 || x > width + 30 || y > height + 30)
          continue;
        const r = 10;
        ctx.lineCap = 'round';
        ctx.globalAlpha = 1;
        ctx.beginPath();
        ctx.moveTo(x - r, y - r); ctx.lineTo(x + r, y + r);
        ctx.moveTo(x - r, y + r); ctx.lineTo(x + r, y - r);
        ctx.strokeStyle = '#FFFFFF';
        ctx.lineWidth = 8;
        ctx.stroke();
        ctx.strokeStyle = '#FF7A00';
        ctx.lineWidth = 4.5;
        ctx.stroke();
        if (e.label) {
          ctx.font = 'bold 16px "BIZ UDPGothic", "Yu Gothic UI", sans-serif';
          ctx.textAlign = 'left';
          ctx.textBaseline = 'alphabetic';
          ctx.lineWidth = 3;
          ctx.strokeStyle = '#000000';
          ctx.strokeText(e.label, x + 12, y - 8);
          ctx.fillStyle = '#FFFFFF';
          ctx.fillText(e.label, x + 12, y - 8);
        }
      }
      // 観測した地域の震度の四角: 震源のXより上に描く。震源と重なる四角は80%透明にする
      if (areas) {
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.font = 'bold 14px "BIZ UDPGothic", "Yu Gothic UI", sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.lineWidth = 1.6;
        for (const f of areas) {
          const b = f.b;
          if (b[2] < vx || b[0] > vx + vw || b[3] < vy || b[1] > vy + vh)
            continue;
          const scale = areaIntensities?.[f.name];
          if (scale === undefined)
            continue;
          const label = intensityLabel(scale / 10);
          const c = INTENSITY_COLORS[label];
          if (!c)
            continue;
          const x = ((b[0] + b[2]) / 2 - vx) * s;
          const y = ((b[1] + b[3]) / 2 - vy) * s;
          if (x < -16 || y < -16 || x > width + 16 || y > height + 16)
            continue;
          // 震源のXと重なる場合は不透明度80% (100 - 20)
          const overlapsEpicenter = epicenters.some((e) => Math.abs((e.x - vx) * s - x) < 13 + 12 && Math.abs((e.y - vy) * s - y) < 13 + 12);
          ctx.globalAlpha = overlapsEpicenter ? 0.8 : 1;
          ctx.fillStyle = c.bg;
          ctx.fillRect(x - 13, y - 13, 26, 26);
          ctx.strokeStyle = '#ffffff';
          ctx.strokeRect(x - 13, y - 13, 26, 26);
          ctx.fillStyle = c.fg;
          ctx.fillText(shortIntensityLabel(scale / 10), x, y + 0.5);
        }
        ctx.globalAlpha = 1;
      }
      if (tsunamiCoasts) {
        ctx.setTransform(dpr * s, 0, 0, dpr * s, -vx * s * dpr, -vy * s * dpr);
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        const passes: {
          color: string | null;
          alpha: number;
          width: number;
        }[] = [
          { color: '#0F172A', alpha: 0.45, width: 13 },
          { color: '#FFFFFF', alpha: 0.95, width: 9 },
          { color: null, alpha: 1, width: 5.5 },
        ];
        for (const p of passes) {
          for (const [pref, rank] of Object.entries(tsunamiCoasts)) {
            const path = coastPath(pref);
            const color = TSUNAMI_COAST_COLORS[rank];
            if (!path || !color)
              continue;
            ctx.strokeStyle = p.color ?? color;
            ctx.globalAlpha = p.alpha;
            ctx.lineWidth = p.width / s;
            ctx.stroke(path);
          }
        }
        ctx.globalAlpha = 1;
      }
    });
    return () => cancelAnimationFrame(id);
  }, [width, height, vx, vy, vw, vh, s, lvl, areaLvl, ver, prepared, preparedOcean, highlightPrefs, areaIntensities, forecastAreas, tsunamiCoasts, hasTsunamiCoasts, epicenters]);
  return <canvas ref={ref} className="map-canvas" style={{ width, height }}/>;
}
