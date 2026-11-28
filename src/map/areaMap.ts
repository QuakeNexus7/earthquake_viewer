interface AreaItem {
  b: [
    number,
    number,
    number,
    number
  ];
  d: string;
  code: string;
  name: string;
  pref: string;
}
export interface AreaFeature {
  b: [
    number,
    number,
    number,
    number
  ];
  path: Path2D;
  code: string;
  name: string;
  pref: string;
}
const LEVELS = [
  { max: 3.5, load: () => import('../data/map/areas0.json') },
  { max: 9, load: () => import('../data/map/areas1.json') },
  { max: Infinity, load: () => import('../data/map/areas2.json') },
];
const cache: (AreaFeature[] | null)[] = LEVELS.map(() => null);
const pending: (Promise<AreaFeature[]> | null)[] = LEVELS.map(() => null);
export function areaLevelFor(s: number): number {
  return LEVELS.findIndex((l) => s < l.max);
}
export function loadAreaLevel(i: number): Promise<AreaFeature[]> {
  if (cache[i])
    return Promise.resolve(cache[i]!);
  if (!pending[i]) {
    pending[i] = LEVELS[i].load().then((m) => {
      const items = (m.default as unknown) as AreaItem[];
      const feats = items.map((it) => ({ b: it.b, path: new Path2D(it.d), code: it.code, name: it.name, pref: it.pref }));
      cache[i] = feats;
      return feats;
    }).catch((e) => {
      pending[i] = null;
      throw e;
    });
  }
  return pending[i]!;
}
export function bestAreaAvailable(want: number): AreaFeature[] | null {
  if (cache[want])
    return cache[want];
  for (let d = 1; d < LEVELS.length; d++) {
    if (cache[want - d])
      return cache[want - d];
    if (cache[want + d])
      return cache[want + d];
  }
  return null;
}
let hitCtx: CanvasRenderingContext2D | null = null;
export async function findPrefecture(latDeg: number, lonDeg: number, toSvg: (lat: number, lon: number) => {
  x: number;
  y: number;
}): Promise<string | null> {
  const feats = await loadAreaLevel(0).catch(() => null);
  if (!feats)
    return null;
  const p = toSvg(latDeg, lonDeg);
  if (!hitCtx) {
    const cv = document.createElement('canvas');
    hitCtx = cv.getContext('2d');
  }
  if (!hitCtx)
    return null;
  for (const f of feats) {
    const b = f.b;
    if (p.x < b[0] || p.x > b[2] || p.y < b[1] || p.y > b[3])
      continue;
    if (hitCtx.isPointInPath(f.path, p.x, p.y, 'evenodd'))
      return f.pref;
  }
  return null;
}
