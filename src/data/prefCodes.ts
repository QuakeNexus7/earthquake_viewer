export const PREF_BY_STATION_PREFIX: Record<string, string> = {
  ABS: '北海道', HDK: '北海道', HKD: '北海道',
  AOM: '青森県', IWT: '岩手県', MYG: '宮城県', AKT: '秋田県', YMT: '山形県', FKS: '福島県',
  IBR: '茨城県', TCG: '栃木県', GNM: '群馬県', SIT: '埼玉県', CHB: '千葉県', TKY: '東京都', KNG: '神奈川県',
  NIG: '新潟県', TYM: '富山県', ISK: '石川県', FKI: '福井県', YMN: '山梨県', NGN: '長野県',
  GIF: '岐阜県', SZO: '静岡県', AIC: '愛知県', MIE: '三重県',
  SIG: '滋賀県', KYT: '京都府', OSK: '大阪府', HYG: '兵庫県', NAR: '奈良県', WKY: '和歌山県',
  TTR: '鳥取県', SMN: '島根県', OKY: '岡山県', HRS: '広島県', YMG: '山口県',
  TKS: '徳島県', KGW: '香川県', EHM: '愛媛県', KOC: '高知県',
  FKO: '福岡県', SAG: '佐賀県', NGS: '長崎県', KMM: '熊本県', OIT: '大分県', MYZ: '宮崎県', KGS: '鹿児島県', OKN: '沖縄県',
};
export function prefectureOfStation(code: string): string | null {
  return PREF_BY_STATION_PREFIX[code.slice(0, 3)] ?? null;
}
