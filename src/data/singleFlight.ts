// 多重実行の防止（CODE-033）。
// 直前の呼び出しが完了するまで次の呼び出しは何もしない（false を返す）。
// 取得が遅いときにタイマー間隔ごとの要求が積み上がり、古い応答が新しい応答を上書きするのを防ぐ。
export function singleFlight(fn: () => Promise<void>): () => Promise<boolean> {
  let running = false;
  return async () => {
    if (running) return false;
    running = true;
    try {
      await fn();
      return true;
    }
    finally {
      running = false;
    }
  };
}
