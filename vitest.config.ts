import { defineConfig } from 'vitest/config';

// ルートのテストは本体の tests/ のみ。kyoshin-proxy のスペックは別設定（npm run test:proxy）で実行し、
// proxy 側の失敗で本体テストの結果が隠れたり、逆に混ざったりしないようにする（API-003）。
// vitest 同梱の vite と本体の vite はバージョンが異なり型が合わないため、vite.config.ts とは分けて置いている
// （tsc -b の対象は vite.config.ts のみ）。テストは React プラグイン不要。
export default defineConfig({
  // React プラグインを使わないため、JSX を自動ランタイムで変換する
  esbuild: { jsx: 'automatic' },
  test: {
    include: ['tests/**/*.test.{ts,tsx}'],
    exclude: ['node_modules/**', 'kyoshin-proxy/**', 'dist/**', 'release/**'],
  },
});
