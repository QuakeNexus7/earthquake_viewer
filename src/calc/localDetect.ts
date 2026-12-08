/**
 * 強震モニタからの独自検知・独自推定の表示文言（SEISMO-009/010/011/012）。
 * 公式の緊急地震速報（気象庁）とは別物であり、公式 EEW の見出し「緊急地震速報（○○法）」は使わない。
 */
export const LOCAL_ESTIMATE_LABEL = '強震モニタからの独自推定（未検証・参考）';

export type LocalDetectBasis = 'level' | 'level100' | 'plum' | 'unknown';

export function localDetectHeading(basis: LocalDetectBasis): string {
  switch (basis) {
    case 'level':
      return '独自検知（レベル法相当・震度換算／参考情報）';
    case 'level100':
      return '独自検知（レベル法相当・100gal観測／参考情報）';
    case 'plum':
      return '独自検知（PLUM法相当／参考情報）';
    default:
      return '独自検知（参考情報）';
  }
}

/** 公式の地域別予測がなく、自前モデルで合成した地域別予測震度に付ける注記（API-009） */
export const FORECAST_SYNTH_LABEL = '独自計算による参考値（公式発表ではありません）';
