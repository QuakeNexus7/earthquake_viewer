export const INTENSITY_COLORS: Record<string, {
  bg: string;
  fg: string;
}> = {
  '1': { bg: '#F2F2FF', fg: '#000000' },
  '2': { bg: '#B7DDF5', fg: '#000000' },
  '3': { bg: '#0041FF', fg: '#FFFFFF' },
  '4': { bg: '#FAE696', fg: '#000000' },
  '5弱': { bg: '#FFE600', fg: '#000000' },
  '5強': { bg: '#FF9900', fg: '#000000' },
  '6弱': { bg: '#FF2800', fg: '#FFFFFF' },
  '6強': { bg: '#A50021', fg: '#FFFFFF' },
  '7': { bg: '#B40068', fg: '#FFFFFF' },
};
export function intensityLabel(v: number): string {
  if (!Number.isFinite(v))
    return '-';
  if (v >= 6.5)
    return '7';
  if (v >= 6.0)
    return '6強';
  if (v >= 5.5)
    return '6弱';
  if (v >= 5.0)
    return '5強';
  if (v >= 4.5)
    return '5弱';
  if (v >= 3.5)
    return '4';
  if (v >= 2.5)
    return '3';
  if (v >= 1.5)
    return '2';
  return '1';
}
export const TSUNAMI_COLORS: Record<string, {
  bg: string;
  fg: string;
}> = {
  '大津波警報 発表': { bg: '#C800FF', fg: '#FFFFFF' },
  '津波警報 発表': { bg: '#FF2800', fg: '#FFFFFF' },
  '津波注意報 発表': { bg: '#FFE600', fg: '#000000' },
  '津波予報': { bg: '#0090FF', fg: '#FFFFFF' },
  '津波の心配なし': { bg: '#2E7D32', fg: '#FFFFFF' },
};
export const LABEL_SCALE: Record<string, number> = {
  '1': 10, '2': 20, '3': 30, '4': 40, '5弱': 45, '5強': 50, '6弱': 55, '6強': 60, '7': 70,
};
export const scaleOfLabel = (label?: string | null): number => LABEL_SCALE[label ?? ''] ?? 0;
