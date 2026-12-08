// クリーンアップ後に発火しないタイマー（CODE-010）。
// 発火時に isAlive() を再確認し、false なら何もしない。
export function guardedTimeout(isAlive: () => boolean, cb: () => void, ms: number): number {
  return window.setTimeout(() => {
    if (!isAlive()) return;
    cb();
  }, ms);
}
