import { latLonToSvg, svgToLatLon } from '../map/projection';
import type { WeatherState } from '../data/useWeather';
import type { TileSet } from '../data/weather';

// 気象庁のタイルは偶数ズーム(4〜10)だけ使う。範囲外の拡大はブラウザの拡縮に任せる
const TILE_ZOOMS = [4, 6, 8, 10];
const MAX_TILES = 90;
const WORLD_W = latLonToSvg(0, 180).x - latLonToSvg(0, -180).x;

const tileLon = (x: number, n: number) => (x / n) * 360 - 180;
const tileLat = (y: number, n: number) => (Math.atan(Math.sinh(Math.PI * (1 - (2 * y) / n))) * 180) / Math.PI;
const latToTileY = (lat: number, n: number) => {
  const r = (lat * Math.PI) / 180;
  return Math.floor(((1 - Math.asinh(Math.tan(r)) / Math.PI) / 2) * n);
};

interface View { vx: number; vy: number; vw: number; vh: number; s: number }

function tilesFor(v: View) {
  const ideal = Math.log2((WORLD_W * v.s) / 256);
  const z = TILE_ZOOMS.reduce((a, b) => (Math.abs(b - ideal) < Math.abs(a - ideal) ? b : a));
  const n = 2 ** z;
  const tl = svgToLatLon(v.vx, v.vy);
  const br = svgToLatLon(v.vx + v.vw, v.vy + v.vh);
  const x0 = Math.max(0, Math.floor(((tl.lon + 180) / 360) * n));
  const x1 = Math.min(n - 1, Math.floor(((br.lon + 180) / 360) * n));
  const y0 = Math.max(0, latToTileY(Math.min(tl.lat, 85), n));
  const y1 = Math.min(n - 1, latToTileY(Math.max(br.lat, -85), n));
  const out: { z: number; x: number; y: number; left: number; top: number; w: number; h: number }[] = [];
  if ((x1 - x0 + 1) * (y1 - y0 + 1) > MAX_TILES) return out;
  for (let x = x0; x <= x1; x++) {
    for (let y = y0; y <= y1; y++) {
      const a = latLonToSvg(tileLat(y, n), tileLon(x, n));
      const b = latLonToSvg(tileLat(y + 1, n), tileLon(x + 1, n));
      const left = (a.x - v.vx) * v.s;
      const top = (a.y - v.vy) * v.s;
      out.push({ z, x, y, left, top, w: (b.x - a.x) * v.s, h: (b.y - a.y) * v.s });
    }
  }
  return out;
}

function TileLayer({ set, view, opacity, name }: { set: TileSet; view: View; opacity: number; name: string }) {
  const tiles = tilesFor(view);
  return (<div className={`wx-tiles wx-${name}`} style={{ opacity }}>
   {tiles.map((t) => (<img key={`${t.z}/${t.x}/${t.y}`} alt="" draggable={false}
     src={set.url.replace('{z}', String(t.z)).replace('{x}', String(t.x)).replace('{y}', String(t.y))}
     style={{ left: t.left, top: t.top, width: t.w + 0.5, height: t.h + 0.5 }}
     onError={(e) => { e.currentTarget.style.visibility = 'hidden'; }}/>))}
  </div>);
}

const tempColor = (t: number) => {
  const k = Math.min(Math.max((t + 10) / 50, 0), 1); // -10℃〜40℃
  return `hsl(${240 - k * 240}, 85%, 60%)`;
};
const rainColor = (r: number) => (r <= 0 ? '#8896aa' : r < 1 ? '#7fc4ff' : r < 10 ? '#3f8cff' : r < 30 ? '#ffd23f' : '#ff5a3c');

export type AmedasMode = '気温' | '降水量';
function AmedasLayer({ data, mode, view, size }: { data: NonNullable<WeatherState['amedas']>; mode: AmedasMode; view: View; size: { w: number; h: number } }) {
  const shown = data.points
    .map((p) => {
      const v = mode === '気温' ? p.temp : p.rain1h;
      if (v === null) return null;
      const s = latLonToSvg(p.lat, p.lon);
      const x = (s.x - view.vx) * view.s;
      const y = (s.y - view.vy) * view.s;
      return x < -20 || y < -20 || x > size.w + 20 || y > size.h + 20 ? null : { p, v, x, y };
    })
    .filter((q): q is { p: typeof data.points[number]; v: number; x: number; y: number } => q !== null);
  const labels = shown.length <= 220;
  return (<svg className="wx-amedas" width={size.w} height={size.h}>
   {shown.map(({ p, v, x, y }) => {
      const c = mode === '気温' ? tempColor(v) : rainColor(v);
      return (<g key={p.code}>
       <circle cx={x} cy={y} r={labels ? 4 : 2.5} fill={c} stroke="#0c1d31" strokeWidth={1}/>
       {labels && (<text x={x + 6} y={y + 4} fontSize={12} fontWeight={700} fill={c} stroke="#0c1d31" strokeWidth={3} paintOrder="stroke">{mode === '気温' ? v.toFixed(1) : v.toFixed(0)}</text>)}
      </g>);
    })}
  </svg>);
}

const jst = (ms: number) => {
  const d = new Date(ms + 9 * 3600 * 1000);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getUTCMonth() + 1}/${d.getUTCDate()} ${p(d.getUTCHours())}:${p(d.getUTCMinutes())}`;
};

interface Props {
  weather: WeatherState;
  amedasMode: AmedasMode | null;
  opacity: number; // 0〜1
  view: View;
  size: { w: number; h: number };
}
export function WeatherLayers({ weather, amedasMode, opacity, view, size }: Props) {
  const credits: string[] = [];
  if (weather.risk) credits.push(`キキクル ${jst(weather.risk.validMs)}`);
  if (weather.radar) credits.push(`雨雲 ${jst(weather.radar.validMs)}`);
  if (weather.amedas && amedasMode) credits.push(`アメダス${amedasMode} ${jst(weather.amedas.validMs)}`);
  return (<>
   {weather.risk && <TileLayer set={weather.risk} view={view} opacity={opacity} name="risk"/>}
   {weather.radar && <TileLayer set={weather.radar} view={view} opacity={opacity} name="radar"/>}
   {weather.amedas && amedasMode && <AmedasLayer data={weather.amedas} mode={amedasMode} view={view} size={size}/>}
   {(credits.length > 0 || weather.failed.length > 0) && (<div className="wx-credit">
     {credits.length > 0 && <span>気象庁 {credits.join(' / ')}</span>}
     {weather.failed.length > 0 && <span className="wx-fail">取得できません：{weather.failed.join('・')}</span>}
    </div>)}
  </>);
}
