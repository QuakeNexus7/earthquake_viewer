// PCの時計のずれを補正する時計。
// 強震モニターの最新時刻(latest.json)との差を覚えておき、nowMs() で「補正後の現在時刻」を返す。
let offsetMs = 0;
let synced = false;

export const nowMs = (): number => Date.now() + offsetMs;
export const clockOffsetMs = (): number => offsetMs;
export const clockSynced = (): boolean => synced;

// serverMs: サーバー側の現在時刻, localMs: それを受け取った時のPCの時刻
export function syncClock(serverMs: number, localMs: number): void {
  if (!Number.isFinite(serverMs) || !Number.isFinite(localMs)) return;
  const next = serverMs - localMs;
  // 初回・大きなずれはそのまま採用、小さな揺らぎはなだらかに追従
  offsetMs = !synced || Math.abs(next - offsetMs) > 3000 ? next : offsetMs * 0.8 + next * 0.2;
  synced = true;
}
