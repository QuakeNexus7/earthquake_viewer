// OS の「視覚効果を減らす」設定（prefers-reduced-motion: reduce）を購読する（UI-004）
import { useSyncExternalStore } from 'react';

const QUERY = '(prefers-reduced-motion: reduce)';
const mql = () => (typeof window !== 'undefined' && typeof window.matchMedia === 'function' ? window.matchMedia(QUERY) : null);

function subscribe(cb: () => void) {
  const m = mql();
  m?.addEventListener('change', cb);
  return () => m?.removeEventListener('change', cb);
}
export function usePrefersReducedMotion(): boolean {
  return useSyncExternalStore(subscribe, () => mql()?.matches ?? false, () => false);
}
