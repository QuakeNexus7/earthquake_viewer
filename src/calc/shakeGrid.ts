import type { ActiveShakeStation } from './shakeDetection';
export const GRID_DEG = 0.25;
export const LINK_CELLS = 2;
export interface ShakeCell {
  ix: number;
  iy: number;
  latMin: number;
  latMax: number;
  lonMin: number;
  lonMax: number;
  stationCount: number;
  maxValue: number;
  levelTriggered: boolean;
}
export interface ShakeBox {
  id: string;
  cells: ShakeCell[];
  latMin: number;
  latMax: number;
  lonMin: number;
  lonMax: number;
  stationCount: number;
  maxValue: number;
  maxStationName: string;
  levelTriggered: boolean;
  plumValue?: number;
}
export function buildShakeBoxes(stations: ActiveShakeStation[], levelCodes: ReadonlySet<string> = new Set(), gridDeg = GRID_DEG, link = LINK_CELLS): ShakeBox[] {
  const cells = new Map<string, ShakeCell & {
    maxName: string;
  }>();
  for (const st of stations) {
    if (!Number.isFinite(st.lat) || !Number.isFinite(st.lon) || !Number.isFinite(st.peakValue))
      continue;
    const ix = Math.floor(st.lon / gridDeg);
    const iy = Math.floor(st.lat / gridDeg);
    const key = `${ix},${iy}`;
    let c = cells.get(key);
    if (!c) {
      c = {
        ix, iy,
        latMin: iy * gridDeg, latMax: (iy + 1) * gridDeg,
        lonMin: ix * gridDeg, lonMax: (ix + 1) * gridDeg,
        stationCount: 0, maxValue: -Infinity, levelTriggered: false, maxName: '',
      };
      cells.set(key, c);
    }
    c.stationCount += 1;
    if (st.peakValue > c.maxValue) {
      c.maxValue = st.peakValue;
      c.maxName = st.name;
    }
    if (levelCodes.has(st.code))
      c.levelTriggered = true;
  }
  const seen = new Set<string>();
  const boxes: ShakeBox[] = [];
  for (const [startKey, start] of cells) {
    if (seen.has(startKey))
      continue;
    const group: (ShakeCell & {
      maxName: string;
    })[] = [];
    const queue = [start];
    seen.add(startKey);
    while (queue.length > 0) {
      const cur = queue.pop()!;
      group.push(cur);
      for (let dx = -link; dx <= link; dx++) {
        for (let dy = -link; dy <= link; dy++) {
          if (dx === 0 && dy === 0)
            continue;
          const k = `${cur.ix + dx},${cur.iy + dy}`;
          const next = cells.get(k);
          if (next && !seen.has(k)) {
            seen.add(k);
            queue.push(next);
          }
        }
      }
    }
    let top: (ShakeCell & {
      maxName: string;
    }) = group[0];
    for (const c of group)
      if (c.maxValue > top.maxValue)
        top = c;
    group.sort((a, b) => a.iy - b.iy || a.ix - b.ix);
    boxes.push({
      id: `${group[0].ix},${group[0].iy}`,
      cells: group.map(({ maxName: _unused, ...cell }) => cell),
      latMin: Math.min(...group.map((c) => c.latMin)),
      latMax: Math.max(...group.map((c) => c.latMax)),
      lonMin: Math.min(...group.map((c) => c.lonMin)),
      lonMax: Math.max(...group.map((c) => c.lonMax)),
      stationCount: group.reduce((n, c) => n + c.stationCount, 0),
      maxValue: top.maxValue,
      maxStationName: top.maxName,
      levelTriggered: group.some((c) => c.levelTriggered),
    });
  }
  boxes.sort((a, b) => b.maxValue - a.maxValue);
  return boxes;
}
export function hasNewBox(prev: readonly ShakeBox[], next: readonly ShakeBox[]): boolean {
  const overlap = (a: ShakeBox, b: ShakeBox) => a.latMin <= b.latMax && b.latMin <= a.latMax && a.lonMin <= b.lonMax && b.lonMin <= a.lonMax;
  return next.some((n) => !prev.some((p) => overlap(p, n)));
}
