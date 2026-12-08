// Phase 6: 出典・ライセンス・起動案内の文面検査（LEGAL-001/002, SEISMO-002/014/015）
import { describe, expect, it } from 'vitest';
import { readdirSync, readFileSync } from 'node:fs';
import { CHECKING_LABEL, SOURCES } from '../src/data/sources';
import { PAGES } from '../src/components/startupNoticePages';

const text = (p: (typeof PAGES)[number]) => [p.title, ...p.blocks.flatMap((b) => [b.head ?? '', ...b.body])].join('\n');
const allText = PAGES.map(text).join('\n');

describe('LEGAL-001 データ出典一覧', () => {
  it('id が一意で、必須項目がある', () => {
    expect(new Set(SOURCES.map((s) => s.id)).size).toBe(SOURCES.length);
    for (const s of SOURCES) {
      expect(s.name, s.id).toBeTruthy();
      expect(s.usage, s.id).toBeTruthy();
      expect(s.provider, s.id).toBeTruthy();
    }
  });
  it('ライセンス確認済みは license を持ち、未確認は license を持たない（推測で書かない）', () => {
    for (const s of SOURCES) {
      if (s.licenseKnown) expect(s.license, s.id).toBeTruthy();
      else expect(s.license, s.id).toBeUndefined();
    }
    expect(CHECKING_LABEL).toBe('出典確認中');
  });
  it('必須の出典が全て載っている', () => {
    const ids = SOURCES.map((s) => s.id);
    for (const id of ['jma', 'nied-kmoni', 'p2p', 'wolfx', 'natural-earth', 'font-biz', 'otologic', 'soundeffect-lab']) expect(ids).toContain(id);
  });
  it('Natural Earth はパブリックドメイン、OtoLogic は CC BY 4.0、BIZ UDPGothic は OFL 1.1', () => {
    const by = (id: string) => SOURCES.find((s) => s.id === id)!;
    expect(by('natural-earth').license).toBe('パブリックドメイン');
    expect(by('otologic').license).toBe('CC BY 4.0');
    expect(by('font-biz').license).toContain('SIL Open Font License 1.1');
    expect(by('font-biz').credit).toBe('Copyright 2022 The BIZ UDGothic Project Authors');
  });
  it('src/data/map の全 JSON がいずれかの出典に対応づけられている（新しい地図データを足すと落ちる）', () => {
    const covered = new Set(SOURCES.flatMap((s) => s.files ?? []));
    const actual = readdirSync('src/data/map').filter((f) => f.endsWith('.json'));
    for (const f of actual) expect(covered.has(f), f).toBe(true);
    for (const f of covered) expect(actual, f).toContain(f);
  });
  it('地図の出典が不明なものは map/README.md でも不明とされている（食い違い防止）', () => {
    const readme = readFileSync('src/data/map/README.md', 'utf-8');
    for (const f of ['lod0.json', 'areas0.json', 'coast.json']) {
      const row = readme.split('\n').find((l) => l.startsWith(`| \`${f}\``))!;
      expect(row, f).toContain('不明');
    }
    expect(SOURCES.find((s) => s.id === 'map-jp')!.licenseKnown).toBe(false);
  });
  it('音源クレジット: audio/README.md の OtoLogic / 効果音ラボ と一致', () => {
    const readme = readFileSync('src/assets/audio/README.md', 'utf-8');
    expect(readme).toContain('OtoLogic');
    expect(readme).toContain('CC BY 4.0');
    expect(readme).toContain('Sound Effect Lab');
  });
});

describe('LEGAL-002 BIZ UDPGothic のライセンス同梱', () => {
  const ofl = readFileSync('src/assets/fonts/OFL.txt', 'utf-8');
  it('著作権表示と OFL 1.1 の本文を含む', () => {
    expect(ofl).toContain('Copyright 2022 The BIZ UDGothic Project Authors');
    expect(ofl).toContain('SIL OPEN FONT LICENSE Version 1.1 - 26 February 2007');
    expect(ofl).toContain('PERMISSION & CONDITIONS');
    expect(ofl).toContain('DISCLAIMER');
  });
  it('ビルド成果物（public/licenses）にも同一内容が同梱される', () => {
    expect(readFileSync('public/licenses/BIZ-UDPGothic-OFL.txt', 'utf-8')).toBe(ofl);
  });
  it('fonts.css に著作権表示とライセンスの記載がある', () => {
    const css = readFileSync('src/assets/fonts/fonts.css', 'utf-8');
    expect(css).toContain('Copyright 2022 The BIZ UDGothic Project Authors');
    expect(css).toContain('SIL Open Font License');
  });
});

describe('起動案内の文面（SEISMO-002 / 014 / 015）', () => {
  it('SEISMO-002: 特別警報を「受信できる」と書かない。公式定義と、専用表示が無いことを書く', () => {
    expect(allText).not.toMatch(/特別警報[^。]*(も)?受信できます/);
    expect(allText).not.toContain('EEW特別警報');
    expect(allText).toContain('警報のうち震度6弱以上または長周期地震動階級4が予想される場合');
    expect(allText).toContain('専用の判定・表示は行いません');
  });
  it('SEISMO-014: 南海トラフ臨時情報／後発地震注意情報は未対応と明記し、受信できると書かない', () => {
    expect(allText).toMatch(/南海トラフ地震臨時情報[^。]*未対応/);
    expect(allText).not.toMatch(/臨時情報[^。]*を受信(する)?ことができます/);
    expect(allText).not.toContain('後発地震注意報');
  });
  it('SEISMO-015: 予報の条件は公式説明どおり（100ガル・M3.5・震度3・長周期1、論理関係が読める）', () => {
    const forecast = PAGES.flatMap((p) => p.blocks).find((b) => b.head === '緊急地震速報(予報)')!.body.join('');
    expect(forecast).toContain('100ガル以上');
    expect(forecast).toContain('マグニチュード3.5以上、または最大震度3以上、もしくは最大長周期地震動階級1以上');
  });
  it('警報の条件は「2点以上」「震度5弱以上または長周期3以上」', () => {
    const warn = PAGES.flatMap((p) => p.blocks).find((b) => b.head === '緊急地震速報(警報)')!.body.join('');
    expect(warn).toContain('2点以上');
    expect(warn).toContain('最大震度5弱以上または最大長周期地震動階級3以上');
  });
  it('免責: 二次配信・独自推定を含む参考表示で、公式情報によることを書く', () => {
    expect(allText).toContain('二次配信');
    expect(allText).toContain('独自検知・独自推定');
    expect(allText).toContain('気象庁・自治体の公式情報によってください');
  });
});

describe('DOC-001 README が実装と一致している', () => {
  const readme = readFileSync('README.md', 'utf-8');
  it('必須項目の見出しがある', () => {
    for (const h of ['何が見られるか', '表示優先順位', '起動・ビルド', '対応環境と環境ごとの差異', 'データ出典とライセンス', '配布物の構成', '免責']) expect(readme, h).toContain(h);
  });
  it('設定画面の出典一覧の全項目が README の出典表にもある', () => {
    for (const s of SOURCES) expect(readme, s.id).toContain(s.name.replace(/（.*$/, ''));
  });
  it('出典確認中のものは README でも「出典確認中」と書かれている', () => {
    const unknowns = ['強震モニタ（NIED）', 'P2P地震情報', 'Wolfx'];
    for (const n of unknowns) {
      const row = readme.split('\n').find((l) => l.startsWith(`| ${n}`))!;
      expect(row, n).toContain('出典確認中');
    }
  });
  it('未対応の機能を「できる」と書かない（特別警報・臨時情報・音声読み上げ）', () => {
    expect(readme).toContain('専用の判定・表示を行いません');
    expect(readme).toMatch(/臨時情報[^\n]*未対応/);
    expect(readme).toContain('音声読み上げ**: 未実装');
  });
  it('EEW マージ規則・二次配信/独自推定の免責・公式情報によることを明記', () => {
    expect(readme).toContain('Wolfx 優先');
    expect(readme).toContain('二次配信と独自推定を含む参考表示');
    expect(readme).toContain('気象庁・自治体の公式情報によってください');
  });
  it('npm scripts に書いたコマンドが package.json に存在する', () => {
    const scripts = JSON.parse(readFileSync('package.json', 'utf-8')).scripts as Record<string, string>;
    for (const m of readme.matchAll(/^npm run ([\w:-]+)/gm)) expect(scripts, m[1]).toHaveProperty(m[1]);
  });
});
