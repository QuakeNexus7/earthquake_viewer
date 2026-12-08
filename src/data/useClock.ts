// 時刻表示・時間アニメーション専用のクロック（PERF-003）。
// 以前は App ルートに 100ms 間隔（EEW 中）/ 500ms 間隔の時刻 state があり、EEW 中は画面全体が毎秒 10 回再レンダリングされていた。
// 時刻を必要とする末端のコンポーネントだけが useWallClock() で購読することで、再レンダリングをその部分木に閉じ込める。
// 購読者が 0 になったらタイマーを止める。同じ間隔の購読者は 1 本のタイマーを共有する。
import { useSyncExternalStore } from 'react';
import { nowMs } from './clock';

export interface Clock {
  subscribe: (fn: () => void) => () => void;
  getSnapshot: () => number;
  /** テスト用: 購読者数 */
  size: () => number;
}

export function createClock(intervalMs: number, now: () => number): Clock {
  let value = now();
  let timer: ReturnType<typeof setInterval> | undefined;
  const subs = new Set<() => void>();
  const tick = () => {
    value = now();
    subs.forEach((f) => f());
  };
  return {
    subscribe(fn) {
      subs.add(fn);
      if (subs.size === 1) {
        // 購読開始時に値が古ければ更新する（無購読の間は止まっているため）
        const fresh = now();
        if (fresh !== value) {
          value = fresh;
          queueMicrotask(() => { if (subs.has(fn)) fn(); });
        }
        timer = setInterval(tick, intervalMs);
      }
      return () => {
        subs.delete(fn);
        if (subs.size === 0 && timer !== undefined) {
          clearInterval(timer);
          timer = undefined;
        }
      };
    },
    getSnapshot: () => value,
    size: () => subs.size,
  };
}

const clocks = new Map<number, Clock>();
function clockFor(intervalMs: number): Clock {
  let c = clocks.get(intervalMs);
  if (!c) {
    c = createClock(intervalMs, nowMs);
    clocks.set(intervalMs, c);
  }
  return c;
}

/** 補正済みの現在時刻（ms）。intervalMs ごとに、呼び出したコンポーネントだけが再レンダリングされる */
export function useWallClock(intervalMs: number): number {
  const c = clockFor(intervalMs);
  return useSyncExternalStore(c.subscribe, c.getSnapshot);
}
