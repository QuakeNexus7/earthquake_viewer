// ダイアログのフォーカス管理（UI-003）。
//  ・開いたとき: 初期フォーカスをダイアログ内へ移す
//  ・開いている間: Tab / Shift+Tab がダイアログの外へ出ないよう循環させる（フォーカストラップ）
//  ・閉じたとき: 開く前にフォーカスのあった要素へ戻す
import { useEffect } from 'react';
import type { RefObject } from 'react';

const FOCUSABLE = 'a[href],button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])';

export function getFocusable(root: HTMLElement): HTMLElement[] {
  return Array.from(root.querySelectorAll<HTMLElement>(FOCUSABLE)).filter((el) => !el.hasAttribute('hidden') && el.getAttribute('aria-hidden') !== 'true');
}

export function useDialogFocus(ref: RefObject<HTMLElement | null>, initialSelector?: string): void {
  useEffect(() => {
    const root = ref.current;
    if (!root)
      return;
    const prev = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    if (!root.hasAttribute('tabindex'))
      root.tabIndex = -1;
    const initial = (initialSelector ? root.querySelector<HTMLElement>(initialSelector) : null) ?? getFocusable(root)[0] ?? root;
    initial.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Tab')
        return;
      const list = getFocusable(root);
      if (list.length === 0) {
        e.preventDefault();
        root.focus();
        return;
      }
      const first = list[0];
      const last = list[list.length - 1];
      const active = document.activeElement;
      const outside = !root.contains(active);
      if (e.shiftKey && (active === first || active === root || outside)) {
        e.preventDefault();
        last.focus();
      }
      else if (!e.shiftKey && (active === last || outside)) {
        e.preventDefault();
        first.focus();
      }
    };
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
      if (prev && prev !== document.body && document.contains(prev))
        prev.focus();
    };
    // 開いている間の 1 回だけ。initialSelector は固定値で渡す
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
}
