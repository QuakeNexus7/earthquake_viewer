// 区分の境界値。ここで丸めると「3m区分なのに予想1.0m」のように表示が食い違うため、
// 境界直上の値は2桁で示す。
const BAND_EDGES = [1, 3, 5, 10];

export function tsunamiBand(h: number): string | null {
  if (!Number.isFinite(h) || h < 0.2)
    return null;
  let v = (Math.round(h * 10) / 10).toFixed(1);
  // 丸めた表示が境界と一致し、実際の値は境界を超えている場合 (例: 1.04m → 「1.0m」の3m区分) は2桁表示にする
  const edge = BAND_EDGES.find((e) => e === Math.round(h * 10) / 10 && h > e);
  if (edge !== undefined) {
    v = h.toFixed(2) === edge.toFixed(2) ? (edge + 0.01).toFixed(2) : h.toFixed(2);
  }
  if (h <= 1)
    return `1m（予想${v}m）`;
  if (h <= 3)
    return `3m（予想${v}m）`;
  if (h <= 5)
    return `5m（予想${v}m）`;
  if (h <= 10)
    return `10m（予想${v}m）`;
  return `10m超（予想${v}m）`;
}
