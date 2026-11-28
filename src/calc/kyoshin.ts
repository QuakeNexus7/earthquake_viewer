export type ColorRow = [
  number,
  number,
  number,
  number
];
export interface KyoshinPoint {
  c: string;
  n: string;
  la: number;
  lo: number;
  x: number;
  y: number;
  ox: number;
  oy: number;
}
export interface KyoshinReading {
  code: string;
  name: string;
  lat: number;
  lon: number;
  value: number;
}
export const MAX_COLOR_DISTANCE = 8;
export function intensityToRgb(v: number, table: ColorRow[]): string {
  if (!Number.isFinite(v))
    return 'rgb(0,0,0)';
  const i = Math.min(Math.max(Math.round((v - table[0][0]) * 10), 0), table.length - 1);
  const [, r, g, b] = table[i];
  return `rgb(${r},${g},${b})`;
}
export function buildLookup(table: ColorRow[]) {
  const exact = new Map<number, number>();
  for (const [v, r, g, b] of table)
    exact.set((r << 16) | (g << 8) | b, v);
  return { exact, table };
}
export type Lookup = ReturnType<typeof buildLookup>;
export function colorToIntensity(r: number, g: number, b: number, a: number, lk: Lookup): number | null {
  if (a < 128)
    return null;
  const hit = lk.exact.get((r << 16) | (g << 8) | b);
  if (hit !== undefined)
    return hit;
  let best = Infinity;
  let bestV: number | null = null;
  for (const [v, tr, tg, tb] of lk.table) {
    const d = Math.hypot(r - tr, g - tg, b - tb);
    if (d < best) {
      best = d;
      bestV = v;
    }
  }
  return best <= MAX_COLOR_DISTANCE ? bestV : null;
}
export function readFrame(rgba: Uint8ClampedArray | Uint8Array, width: number, height: number, points: KyoshinPoint[], lk: Lookup): KyoshinReading[] {
  const at = (x: number, y: number): number | null => {
    if (x < 0 || y < 0 || x >= width || y >= height)
      return null;
    const i = (y * width + x) * 4;
    return colorToIntensity(rgba[i], rgba[i + 1], rgba[i + 2], rgba[i + 3], lk);
  };
  const around = (cx: number, cy: number): number | null => {
    const vals: number[] = [];
    for (let dy = -1; dy <= 1; dy++)
      for (let dx = -1; dx <= 1; dx++) {
        const v = at(cx + dx, cy + dy);
        if (v !== null)
          vals.push(v);
      }
    if (vals.length === 0)
      return null;
    vals.sort((a, b) => a - b);
    return vals[Math.floor(vals.length / 2)];
  };
  const out: KyoshinReading[] = [];
  for (const p of points) {
    const v = around(p.x + p.ox, p.y + p.oy) ?? (p.ox !== 0 || p.oy !== 0 ? around(p.x, p.y) : null);
    if (v !== null)
      out.push({ code: p.c, name: p.n, lat: p.la, lon: p.lo, value: v });
  }
  return out;
}
