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

// ---- コントラスト（UI-002）----
// 震度・津波の配色は気象庁の標準色のため、色そのものは変えない。
// 白文字との組み合わせで WCAG AA（通常文字 4.5:1）に届かないもの:
//   津波予報 #0090FF / 白 = 3.26、震度6弱・津波警報 #FF2800 / 白 = 3.78、大津波警報 #C800FF / 白 = 4.29
// 対応方針: 大きな文字（バッジ・バナー。AA の大きい文字は 3:1 以上）はそのまま使い、
// 小さなラベル文字には黒の縁取り（text-shadow）を付けて可読性を補う（badgeStyle）。
// 縁取りは比率そのものを改善するものではなく、補助の対策である。
export const AA_NORMAL_TEXT = 4.5;
function channel(v: number): number {
  const c = v / 255;
  return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
}
function luminance(hex: string): number {
  const h = hex.replace('#', '');
  const n = parseInt(h.length === 3 ? h.split('').map((x) => x + x).join('') : h, 16);
  return 0.2126 * channel((n >> 16) & 255) + 0.7152 * channel((n >> 8) & 255) + 0.0722 * channel(n & 255);
}
/** WCAG 2.x のコントラスト比 */
export function contrastRatio(a: string, b: string): number {
  const la = luminance(a);
  const lb = luminance(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}
export const LEGIBILITY_OUTLINE = '0 0 2px rgba(0,0,0,.75), 0 0 1px rgba(0,0,0,.9)';
/** 小さなラベル用のスタイル。AA 未満の配色には縁取りを付ける */
export function badgeStyle(c: { bg: string; fg: string }): { background: string; color: string; textShadow?: string } {
  return contrastRatio(c.fg, c.bg) < AA_NORMAL_TEXT
    ? { background: c.bg, color: c.fg, textShadow: LEGIBILITY_OUTLINE }
    : { background: c.bg, color: c.fg };
}
