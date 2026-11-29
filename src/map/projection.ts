const R = 6378137;
const MIN_X = 13684795.142752305;
const MAX_Y = 5709678.845933114;
const SCALE = 0.0002834890929689943;
const OFFSET_X = 10.000000000000057;
const OFFSET_Y = 19.982095945899232;
export const SVG_SIZE = 1000;
export interface Point {
  x: number;
  y: number;
}
export function latLonToSvg(latDeg: number, lonDeg: number): Point {
  const mx = (R * lonDeg * Math.PI) / 180;
  const my = R * Math.log(Math.tan(Math.PI / 4 + (latDeg * Math.PI) / 360));
  return { x: (mx - MIN_X) * SCALE + OFFSET_X, y: (MAX_Y - my) * SCALE + OFFSET_Y };
}
export function svgToLatLon(x: number, y: number): {
  lat: number;
  lon: number;
} {
  const mx = (x - OFFSET_X) / SCALE + MIN_X;
  const my = MAX_Y - (y - OFFSET_Y) / SCALE;
  return {
    lon: (mx / R) * (180 / Math.PI),
    lat: (2 * Math.atan(Math.exp(my / R)) - Math.PI / 2) * (180 / Math.PI),
  };
}
const topLeft = latLonToSvg(46.0, 129.0);
const bottomRight = latLonToSvg(31.0, 146.0);
export const JAPAN_BOX = {
  width: bottomRight.x - topLeft.x,
  height: bottomRight.y - topLeft.y,
};
export const JAPAN_CENTER: Point = {
  x: (topLeft.x + bottomRight.x) / 2,
  y: (topLeft.y + bottomRight.y) / 2,
};
export const ZOOM_STEPS = [
  { pct: 50, zoom: 5 },
  { pct: 75, zoom: 6 },
  { pct: 100, zoom: 7 },
  { pct: 125, zoom: 8 },
  { pct: 150, zoom: 9 },
  { pct: 200, zoom: 10 },
  { pct: 300, zoom: 11 },
  { pct: 400, zoom: 12 },
] as const;
export const DEFAULT_ZOOM_INDEX = 2;
export const MIN_ZOOM = 4;
export const MAX_ZOOM = 12;
export const DEFAULT_ZOOM = 7;
