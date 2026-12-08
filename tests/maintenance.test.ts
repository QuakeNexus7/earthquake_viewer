// Phase 8: 保守性（CODE-004/011/012/013/014/015/028/034）
import { describe, expect, it } from 'vitest';
import { execSync } from 'node:child_process';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

const read = (p: string) => readFileSync(p, 'utf-8');
const walk = (d: string): string[] => readdirSync(d).flatMap((f) => {
  const p = join(d, f);
  return statSync(p).isDirectory() ? walk(p) : [p];
});
const srcFiles = walk('src').filter((f) => /\.(ts|tsx)$/.test(f));

describe('CODE-034 lint', () => {
  it('package.json に lint スクリプトがあり、警告数の上限（ラチェット）が設定されている', () => {
    const lint = JSON.parse(read('package.json')).scripts.lint as string;
    expect(lint).toMatch(/^oxlint src --max-warnings \d+$/);
  });
  it('CI（deploy.yml）が lint と test をビルド前に実行する', () => {
    const y = read('.github/workflows/deploy.yml');
    const iLint = y.indexOf('npm run lint');
    const iTest = y.indexOf('npm test');
    const iBuild = y.indexOf('npm run build');
    expect(iLint).toBeGreaterThan(-1);
    expect(iTest).toBeGreaterThan(iLint);
    expect(iBuild).toBeGreaterThan(iTest);
  });
  it('oxlint が通る（error なし・警告数が上限以下）', () => {
    expect(() => execSync('npx oxlint src --max-warnings ' + /--max-warnings (\d+)/.exec(read('package.json'))![1], { stdio: 'pipe' })).not.toThrow();
  }, 60000);
});

describe('CODE-004 any の禁止', () => {
  it('typescript/no-explicit-any は error。例外は旧パーサ realSource.ts のみ（警告扱いで段階的に削減）', () => {
    const c = JSON.parse(read('.oxlintrc.json'));
    expect(c.rules['typescript/no-explicit-any']).toBe('error');
    expect(c.overrides).toHaveLength(1);
    expect(c.overrides[0].files).toEqual(['src/data/realSource.ts']);
    expect(c.overrides[0].rules['typescript/no-explicit-any']).toBe('warn');
  });
  it('realSource.ts 以外のソースに明示的な any がない', () => {
    for (const f of srcFiles.filter((x) => !x.endsWith('realSource.ts'))) {
      const code = read(f).split('\n').filter((l) => !l.trim().startsWith('//')).join('\n');
      expect(code, f).not.toMatch(/:\s*any\b|<any>|\bas any\b/);
    }
  });
});

describe('CODE-013 / 015 / 028 / 014', () => {
  it('コナミコマンド風のキー入力リスナーがない', () => {
    expect(read('src/App.tsx')).not.toMatch(/ArrowUp|SEQ = \[/);
  });
  it('kyoshinOn 定数固定がない', () => {
    for (const f of srcFiles) expect(read(f), f).not.toContain('kyoshinOn');
  });
  it('index.html の favicon は相対パス（vite の base: ./ と整合）', () => {
    expect(read('index.html')).toContain('href="./favicon.svg"');
    expect(read('vite.config.ts')).toContain("base: './'");
  });
  it('未使用の防災計算モジュールは「未接続・未実装」と明記され、画面（本体）から import されていない', () => {
    for (const [file, mod] of [['src/calc/homeQuake.ts', 'homeQuake'], ['src/calc/longPeriod.ts', 'longPeriod']]) {
      expect(read(file).split('\n')[0]).toContain('未接続・未実装');
      const importers = srcFiles.filter((f) => f !== file && new RegExp(`from '[^']*/${mod}'`).test(read(f)));
      expect(importers, mod).toEqual([]);
    }
    expect(read('README.md')).toContain('未実装扱い');
  });
});
