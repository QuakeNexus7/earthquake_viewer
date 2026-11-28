import { SVG_SIZE } from './projection';
export const RENDER_SCALE = 1;
export const TILE_PX = 256;
export const TILE_UNITS = TILE_PX / RENDER_SCALE;
const GRID = Math.ceil((SVG_SIZE * RENDER_SCALE) / TILE_PX);
const urls = import.meta.glob('../../assets/images/tiles/tile_*_*.png', {
  eager: true, query: '?url', import: 'default',
}) as Record<string, string>;
export interface Tile {
  url: string;
  x: number;
  y: number;
  size: number;
}
export const TILES: Tile[] = Object.entries(urls).flatMap(([path, url]) => {
  const m = path.match(/tile_(\d+)_(\d+)\.png$/);
  if (!m)
    return [];
  const col = Number(m[1]);
  const row = Number(m[2]);
  if (col >= GRID || row >= GRID)
    return [];
  return [{ url, x: col * TILE_UNITS, y: row * TILE_UNITS, size: TILE_UNITS }];
});
export function loadAllTiles(): Promise<boolean> {
  return Promise.all(TILES.map((t) => new Promise<boolean>((resolve) => {
    const img = new Image();
    img.onload = () => resolve(true);
    img.onerror = () => resolve(false);
    img.src = t.url;
  }))).then((r) => r.length > 0 && r.every(Boolean));
}
