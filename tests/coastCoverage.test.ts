import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';

/**
 * DATA-001: coast.json（津波の海岸線ハイライト用）と47都道府県の突合。
 *
 * - 内陸県は海岸線を持たないので coast に無くて正しい（除外リストとして明示）。
 * - 沖縄県は areas0.json の区域ポリゴンから生成した（src/data/map/README.md 参照）。
 */
const PREFS47 = [
  '北海道', '青森県', '岩手県', '宮城県', '秋田県', '山形県', '福島県',
  '茨城県', '栃木県', '群馬県', '埼玉県', '千葉県', '東京都', '神奈川県',
  '新潟県', '富山県', '石川県', '福井県', '山梨県', '長野県', '岐阜県',
  '静岡県', '愛知県', '三重県', '滋賀県', '京都府', '大阪府', '兵庫県',
  '奈良県', '和歌山県', '鳥取県', '島根県', '岡山県', '広島県', '山口県',
  '徳島県', '香川県', '愛媛県', '高知県', '福岡県', '佐賀県', '長崎県',
  '熊本県', '大分県', '宮崎県', '鹿児島県', '沖縄県',
];

/** 海に面しておらず、coast.json に無くても妥当な県（監査報告書 DATA-001 の「内陸5県」）。 */
const INLAND_WITHOUT_COAST = ['栃木県', '群馬県', '山梨県', '岐阜県', '奈良県'];

/** 沿岸県なのに coast.json に無い、既知の欠落。解消したら空にする。 */
const KNOWN_COAST_GAPS: string[] = [];

const coast = JSON.parse(readFileSync('src/data/map/coast.json', 'utf8')) as Record<string, string>;
const keys = Object.keys(coast);

describe('DATA-001 coast.json と47都道府県の突合', () => {
  it('47都道府県の一覧が47件で重複がない（テスト自体の健全性）', () => {
    expect(PREFS47).toHaveLength(47);
    expect(new Set(PREFS47).size).toBe(47);
  });

  it('coast のキーはすべて47都道府県のいずれか（表記ゆれ・余計なキーがない）', () => {
    expect(keys.filter((k) => !PREFS47.includes(k))).toEqual([]);
  });

  it('欠落している都道府県は「内陸県の除外リスト」と「既知の欠落」だけである', () => {
    const missing = PREFS47.filter((p) => !(p in coast));
    const unexpected = missing.filter((p) => !INLAND_WITHOUT_COAST.includes(p) && !KNOWN_COAST_GAPS.includes(p));
    expect(unexpected, `想定外に欠落: ${unexpected.join(',')}`).toEqual([]);
  });

  it('既知の欠落リストが古くなっていない（データを追加したらリストから外す）', () => {
    const stale = KNOWN_COAST_GAPS.filter((p) => p in coast);
    expect(stale, `coast に追加済み。KNOWN_COAST_GAPS から外すこと: ${stale.join(',')}`).toEqual([]);
  });

  it('内陸県の除外リストと既知の欠落リストは互いに重ならない', () => {
    expect(INLAND_WITHOUT_COAST.filter((p) => KNOWN_COAST_GAPS.includes(p))).toEqual([]);
  });

  it('各エントリは空でない SVG パス文字列（M で始まる）', () => {
    for (const [pref, d] of Object.entries(coast)) {
      expect(typeof d, pref).toBe('string');
      expect(d.length, pref).toBeGreaterThan(0);
      expect(d.startsWith('M'), pref).toBe(true);
    }
  });

  it('沖縄の津波予報区に対応する海岸線がある', () => {
    const src = readFileSync('src/data/realSource.ts', 'utf8');
    expect(src).toContain("'沖縄本島地方': ['沖縄県']");
    expect(coast['沖縄県']?.length).toBeGreaterThan(1000);
  });
});
