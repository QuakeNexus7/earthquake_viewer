import { describe, it, expect } from 'vitest';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

/**
 * DUP-001 / PERF-001 / DUP-002: 配布物の肥大・重複の再発防止。
 *
 * Phase 3 で次を整理した（根拠は完了報告書と src/data/map/README.md を参照）:
 *  - ルート assets/（72.8MB・コード/設定/CI から参照ゼロ・生成スクリプトの出力先でもない）を除外
 *  - src/data/stations.json（import 元ゼロ・参照先 CSV も不在のデモデータ）を削除
 *  - src/types/earthquake.ts（import 元ゼロの旧型定義）を削除し、型定義を src/types/quake.ts に一本化
 */
const read = (p: string) => readFileSync(p, 'utf8');
const walk = (dir: string): string[] => readdirSync(dir).flatMap((n) => {
  const p = join(dir, n);
  return statSync(p).isDirectory() ? walk(p) : [p];
});

describe('配布物の構成（DUP-001 / PERF-001 / DUP-002）', () => {
  it('ルート assets/ が存在しない（アプリが使う資産は src/assets/ のみ）', () => {
    expect(existsSync('assets'), 'ルート assets/ が復活している。必要なら src/assets/ に置き、import で参照すること').toBe(false);
    expect(existsSync('src/assets')).toBe(true);
  });

  it('dist/ は .gitignore で除外されている（ビルド出力を配布物に含めない）', () => {
    const lines = read('.gitignore').split(/\r?\n/).map((l) => l.replace(/^\uFEFF/, '').trim());
    expect(lines).toContain('/dist/');
  });

  it('electron-builder の梱包対象は dist/ と electron/ のみ（ルート assets/ を梱包しない）', () => {
    const pkg = JSON.parse(read('package.json')) as { build: { files: string[] } };
    expect(pkg.build.files).toEqual(['dist/**/*', 'electron/**/*']);
  });

  it('デモ専用の stations.json が src/data/ に残っていない', () => {
    expect(existsSync('src/data/stations.json')).toBe(false);
  });

  it('型定義は src/types/quake.ts に一本化されている（旧 earthquake.ts がない）', () => {
    expect(existsSync('src/types/earthquake.ts')).toBe(false);
    expect(existsSync('src/types/quake.ts')).toBe(true);
    const offenders = walk('src').filter((f) => /\.(ts|tsx)$/.test(f) && /types\/earthquake['"]/.test(read(f)));
    expect(offenders).toEqual([]);
  });

  it('src/types/ 内の .ts は quake.ts と assets.d.ts のみ（import 元ゼロの型定義を溜めない）', () => {
    expect(readdirSync('src/types').sort()).toEqual(['assets.d.ts', 'quake.ts']);
  });

  it('src/ 配下の（地図 JSON 以外の）ファイルが、src 外のルート assets/ を相対パスで参照していない', () => {
    // src/x/y.ts から見て ../../assets/ はルート assets/ を指す。src/assets/ への参照（./assets, ../assets）は正当。
    const bad: string[] = [];
    for (const f of walk('src').filter((p) => /\.(ts|tsx|css)$/.test(p))) {
      const depth = f.split(/[\\/]/).length - 1; // src 直下=1
      const toRoot = '../'.repeat(depth);
      if (read(f).includes(`${toRoot}assets/`)) bad.push(f);
    }
    expect(bad).toEqual([]);
  });
});
