export function tsunamiBand(h: number): string | null {
  if (!Number.isFinite(h) || h < 0.2)
    return null;
  const v = (Math.round(h * 10) / 10).toFixed(1);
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
