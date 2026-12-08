// 地図 Canvas の代替テキスト（UI-001）。スクリーンリーダー向けに、地図が今何を表示しているかを要約する。
// 公式情報と独自推定を混同しない原則に従い、独自検知は「独自検知・参考情報」と明示する。
export interface MapSummaryInput {
  mode: 'eew' | 'local' | 'info' | 'idle';
  epicenterName?: string;
  maxIntensityLabel?: string;
  /** 同時に発表中の EEW の件数（mode:'eew'） */
  eewCount?: number;
  /** 津波情報の区分（「津波の心配なし」や未受信は null / undefined） */
  tsunamiLabel?: string | null;
  tsunamiStale?: boolean;
}

export function mapAriaLabel(i: MapSummaryInput): string {
  const place = i.epicenterName ? `震央 ${i.epicenterName}` : '震央不明';
  const max = i.maxIntensityLabel && i.maxIntensityLabel !== '-' ? `、最大震度 ${i.maxIntensityLabel}` : '';
  let head: string;
  switch (i.mode) {
    case 'eew': {
      const more = (i.eewCount ?? 1) > 1 ? `（ほか${(i.eewCount ?? 1) - 1}件）` : '';
      head = `地図（緊急地震速報${more}）：${place}${max ? max.replace('最大震度', '予想最大震度') : ''}`;
      break;
    }
    case 'local':
      head = `地図（独自検知・参考情報。公式の緊急地震速報ではありません）：強震モニタからの独自推定、推定${place}`;
      break;
    case 'info':
      head = `地図（地震情報）：${place}${max}`;
      break;
    default:
      head = '地図：日本周辺。強震モニタの観測点と気象レイヤーを表示';
  }
  const tsu = i.tsunamiLabel ? `。津波：${i.tsunamiLabel}${i.tsunamiStale ? '（情報の更新が止まっています。公式情報を確認してください）' : ''}` : '';
  return head + tsu;
}
