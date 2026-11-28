let cache: Map<string, Path2D> | null = null;
let pending: Promise<Map<string, Path2D>> | null = null;
export function loadCoast(): Promise<Map<string, Path2D>> {
  if (cache)
    return Promise.resolve(cache);
  if (!pending) {
    pending = import('../data/map/coast.json').then((m) => {
      const items = (m.default as unknown) as Record<string, string>;
      const map = new Map<string, Path2D>();
      for (const [pref, d] of Object.entries(items))
        map.set(pref, new Path2D(d));
      cache = map;
      return map;
    }).catch((e) => {
      pending = null;
      throw e;
    });
  }
  return pending;
}
export function coastPath(pref: string): Path2D | null {
  return cache?.get(pref) ?? null;
}
