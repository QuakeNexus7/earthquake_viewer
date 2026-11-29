// 世界の国境 (Natural Earth 110m, パブリックドメイン) の描画用データ
interface WorldItem {
  b: [number, number, number, number];
  d: string;
  name: string;
}
export interface WorldFeature {
  b: [number, number, number, number];
  path: Path2D;
  name: string;
}
let cache: WorldFeature[] | null = null;
let pending: Promise<WorldFeature[]> | null = null;
export function loadWorld(): Promise<WorldFeature[]> {
  if (cache)
    return Promise.resolve(cache);
  if (!pending) {
    pending = import('../data/map/world.json').then((m) => {
      const items = (m.default as unknown) as WorldItem[];
      const feats = items.map((it) => ({ b: it.b, path: new Path2D(it.d), name: it.name }));
      cache = feats;
      return feats;
    }).catch((e) => {
      pending = null;
      throw e;
    });
  }
  return pending;
}
export function worldAvailable(): WorldFeature[] | null {
  return cache;
}
