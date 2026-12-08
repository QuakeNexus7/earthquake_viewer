// データ出典・ライセンスの一覧（LEGAL-001）。設定画面に表示する。
// 方針:
//  ・実際にアプリが使うものだけを載せる。
//  ・出典・ライセンスが確認できないものは推測で書かず、licenseKnown:false として「出典確認中」と表示する。
//  ・法令（気象業務法など）への該当性はここでは判断しない。出典と免責の表示のみを行う。
// 地図データの詳細・確認状況は src/data/map/README.md を参照（このファイルと食い違わないこと。tests/sources.test.ts が一部を検査する）。
export interface SourceEntry {
  id: string;
  name: string;
  /** アプリ内での用途 */
  usage: string;
  provider: string;
  url?: string;
  /** ライセンス／利用条件。licenseKnown:false の間は表示しない（「出典確認中」と表示する） */
  license?: string;
  licenseKnown: boolean;
  /** 表示すべきクレジット文言 */
  credit?: string;
  note?: string;
  /** この出典に対応するリポジトリ内のファイル（tests/sources.test.ts で網羅を確認） */
  files?: string[];
}

export const CHECKING_LABEL = '出典確認中';

export const SOURCES: SourceEntry[] = [
  {
    id: 'jma', name: '気象庁（気象レイヤー）', usage: '雨雲レーダー（高解像度降水ナウキャスト）・キキクル（危険度分布）・アメダスの表示',
    provider: '気象庁', url: 'https://www.jma.go.jp/',
    license: '気象庁ホームページの利用規約に従う（https://www.jma.go.jp/jma/kishou/info/coment.html）', licenseKnown: true,
    credit: '出典：気象庁',
    note: '本アプリは気象庁が公開している画像・データをブラウザから直接取得して表示します。',
  },
  {
    id: 'nied-kmoni', name: '強震モニタ', usage: '観測点の揺れ（リアルタイム画像）の表示と、独自検知・独自推定の元データ',
    provider: '国立研究開発法人防災科学技術研究所（NIED）', url: 'https://www.kmoni.bosai.go.jp/',
    licenseKnown: false,
    note: '画像を元にした参考表示です。独自検知・独自推定は公式の情報ではありません。',
  },
  {
    id: 'p2p', name: 'P2P地震情報', usage: '地震情報（震度速報・震源・震度）と、緊急地震速報の二次配信',
    provider: 'P2P地震情報', url: 'https://www.p2pquake.net/',
    licenseKnown: false,
    note: '二次配信のため、遅延・欠落があり得ます。',
  },
  {
    id: 'wolfx', name: 'Wolfx', usage: '緊急地震速報・津波情報の二次配信',
    provider: 'Wolfx', url: 'https://wolfx.jp/',
    licenseKnown: false,
    note: '二次配信のため、遅延・欠落があり得ます。',
  },
  {
    id: 'map-jp', name: '日本の地図データ（陸域・区域・海岸線）', usage: '地図の描画、区域の判定、津波の海岸表示',
    provider: '不明',
    licenseKnown: false,
    note: '元データ・生成方法がリポジトリ内に記録されていません。詳細は src/data/map/README.md。沖縄県の海岸線データは未収録です。',
    files: ['lod0.json', 'lod1.json', 'lod2.json', 'lod3.json', 'areas0.json', 'areas1.json', 'areas2.json', 'coast.json'],
  },
  {
    id: 'natural-earth', name: 'Natural Earth（世界の国境）', usage: '日本周辺の背景としての国境線',
    provider: 'Natural Earth', url: 'https://www.naturalearthdata.com/',
    license: 'パブリックドメイン', licenseKnown: true,
    note: 'ソースコード内のコメントに基づく記載です（元ファイルとの照合は未実施）。',
    files: ['world.json'],
  },
  {
    id: 'kmoni-points', name: '強震モニタの観測点座標・色階調表', usage: '画像から震度を読み取るための観測点位置と色対応表',
    provider: '不明', licenseKnown: false,
    note: '作成元の記録がありません（src/data/kyoshin-points.json, kyoshin-colormap.json）。',
  },
  {
    id: 'ocean-stations', name: '海底地震津波観測網の観測点', usage: '地図上の観測点位置の表示（観測値は使っていません）',
    provider: '地震調査研究推進本部／防災科学技術研究所（ソース内コメントに記載の出典）',
    licenseKnown: false,
    note: '座標の転記元はソース内コメントにあるが、利用条件は未確認です（src/data/oceanStations.ts）。',
  },
  {
    id: 'font-biz', name: 'BIZ UDPGothic', usage: '画面の文字',
    provider: 'The BIZ UDGothic Project Authors',
    license: 'SIL Open Font License 1.1', licenseKnown: true,
    credit: 'Copyright 2022 The BIZ UDGothic Project Authors',
    note: 'ライセンス全文は下の「ライセンス全文」に表示しています（配布物の licenses/BIZ-UDPGothic-OFL.txt にも同梱）。',
  },
  {
    id: 'otologic', name: 'OtoLogic（効果音）', usage: '通知音（News Alert 03-1・04-1、News Accent 01-1・01-2）',
    provider: 'OtoLogic', url: 'https://otologic.jp/',
    license: 'CC BY 4.0', licenseKnown: true,
    credit: '音源：OtoLogic（CC BY 4.0）',
  },
  {
    id: 'soundeffect-lab', name: '効果音ラボ（警告音）', usage: '警報音（警告音1・2）',
    provider: '効果音ラボ', url: 'https://soundeffect-lab.info/',
    license: '効果音ラボの利用規約・FAQ に従う（アプリへの組み込みは可。効果音集・サウンドボードにはしない）', licenseKnown: true,
    credit: '効果音：効果音ラボ',
  },
];
