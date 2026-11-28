export function calcQuakeModel(m: number, lKm: number, avs30Mps: number) {
  if (!Number.isFinite(avs30Mps) || avs30Mps <= 0)
    avs30Mps = 250;
  if (!Number.isFinite(m) || !Number.isFinite(lKm))
    return { i0: NaN, i1: NaN, intensityValue: NaN };
  if (lKm < 0)
    lKm = 0;
  const a = 1.9, b = 3.2, c = 1.6, e = 0.002;
  const lf = Math.pow(10, 0.5 * m - 1.9);
  const lr = Math.max(lKm - lf / 2, 1);
  const hs = Math.max(10, Math.pow(10, 0.5 * m - 2.5));
  const lp = Math.sqrt(lr * lr + hs * hs);
  const i0 = a * m - b * Math.log10(lp) - c - e * lp;
  const amp = Math.pow(10, 1.83 - 0.66 * Math.log10(avs30Mps));
  const i1 = i0 + 2 * Math.log10(amp);
  return { i0, i1, intensityValue: Math.min(7, Math.max(0, i1)) };
}
