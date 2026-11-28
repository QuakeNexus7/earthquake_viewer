interface Item {
  b: [
    number,
    number,
    number,
    number
  ];
  d: string;
}
export interface Feature {
  b: [
    number,
    number,
    number,
    number
  ];
  path: Path2D;
}
const LEVELS = [
  { max: 0.9, load: () => import('../data/map/lod0.json') },
  { max: 3.5, load: () => import('../data/map/lod1.json') },
  { max: 13, load: () => import('../data/map/lod2.json') },
  { max: Infinity, load: () => import('../data/map/lod3.json') },
];
const cache: (Feature[] | null)[] = LEVELS.map(() => null);
const pending: (Promise<Feature[]> | null)[] = LEVELS.map(() => null);
export function levelFor(s: number): number {
  return LEVELS.findIndex((l) => s < l.max);
}
export function loadLevel(i: number): Promise<Feature[]> {
  if (cache[i])
    return Promise.resolve(cache[i]!);
  if (!pending[i]) {
    pending[i] = LEVELS[i].load().then((m) => {
      const items = (m.default as unknown) as Item[];
      const feats = items.map((it) => ({ b: it.b, path: new Path2D(it.d) }));
      cache[i] = feats;
      return feats;
    }).catch((e) => {
      pending[i] = null;
      throw e;
    });
  }
  return pending[i]!;
}
export function bestAvailable(want: number): Feature[] | null {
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
