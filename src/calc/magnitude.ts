export function mjToMw(mj: number, opts?: {
  faultType?: string;
  depthKm?: number;
}): number {
  if (!Number.isFinite(mj))
    return NaN;
  const shallow = opts?.depthKm === undefined || !Number.isFinite(opts.depthKm) || opts.depthKm <= 60;
  const inland = opts?.faultType === '内陸';
  return inland && shallow ? 0.78 * mj + 1.08 : mj;
}
