import { describe, it, expect } from 'vitest';
import { createRequire } from 'node:module';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

const require_ = createRequire(import.meta.url);
const csp = require_('../electron/csp.cjs') as {
  CONNECT_ORIGINS: string[]; IMG_ORIGINS: string[];
  NOT_USED_IN_ELECTRON: Record<string, string>; LINK_ONLY: Record<string, string>; buildCsp: () => string;
};
const walk = (dir: string): string[] => readdirSync(dir).flatMap((n) => {
  const p = join(dir, n);
  return statSync(p).isDirectory() ? (n === 'assets' ? [] : walk(p)) : /\.(ts|tsx)$/.test(n) ? [p] : [];
});
const originsInSrc = (): Map<string, string> => {
  const found = new Map<string, string>();
  for (const f of walk('src'))
    for (const m of readFileSync(f, 'utf8').matchAll(/\b(https?|wss?):\/\/[a-zA-Z0-9.-]+(?::\d+)?/g))
      if (!/^(https?:\/\/(localhost|127\.0\.0\.1|www\.w3\.org))/.test(m[0])) found.set(m[0], f);
  return found;
};

describe('CODE-001 Electron CSP と接続先の突合', () => {
  it('src 内の全オリジンは、CSP で許可されているか、除外リスト（理由付き）に載っている', () => {
    const allowed = new Set([...csp.CONNECT_ORIGINS, ...csp.IMG_ORIGINS]);
    const unknown: string[] = [];
    for (const [o, f] of originsInSrc()) {
      if (allowed.has(o) || o in csp.NOT_USED_IN_ELECTRON || o in csp.LINK_ONLY) continue;
      unknown.push(`${o} (${f})`);
    }
    expect(unknown).toEqual([]);
  });
  it('気象庁が connect-src と img-src の両方に入っている', () => {
    const c = csp.buildCsp();
    expect(c).toMatch(/img-src[^;]*https:\/\/www\.jma\.go\.jp/);
    expect(c).toMatch(/connect-src[^;]*https:\/\/www\.jma\.go\.jp/);
  });
  it('既存の許可先（強震モニタ・P2P・Wolfx）は維持される', () => {
    const c = csp.buildCsp();
    for (const o of ['http://www.kmoni.bosai.go.jp', 'wss://api.p2pquake.net', 'wss://ws-api.wolfx.jp']) expect(c).toContain(o);
    expect(c).toContain("script-src 'self'");
  });
});
