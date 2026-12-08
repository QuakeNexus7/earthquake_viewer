// タイムアウト付き fetch（CODE-007 / CODE-033）。
// 強震モニタ latest.json・気象庁 API など、応答が返らないと更新ループ全体が止まる取得で共通に使う。
// 応答が !ok のときは例外にする（呼び出し側が壊れた本文を JSON として読まないため）。
export class HttpStatusError extends Error {
  readonly status: number;
  constructor(status: number) {
    super(`HTTP ${status}`);
    this.name = 'HttpStatusError';
    this.status = status;
  }
}

export async function fetchWithTimeout(url: string, timeoutMs: number, init: RequestInit = {}): Promise<Response> {
  const ac = new AbortController();
  const timer = setTimeout(() => ac.abort(), timeoutMs);
  try {
    const res = await fetch(url, { ...init, signal: ac.signal });
    if (!res.ok) throw new HttpStatusError(res.status);
    return res;
  }
  finally {
    clearTimeout(timer);
  }
}
