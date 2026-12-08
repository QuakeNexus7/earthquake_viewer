export interface DataEvent {
  atMs: number;
  kind: string;
}
export interface MetricsSnapshot {
  startedAtMs: number | null;
  fps: number;
  minFps: number | null;
  avgFps: number;
  frameAvgMs: number;
  frameMaxMs: number;
  fpsDrops: number;
  lastDropAtMs: number | null;
  jsErrors: number;
  lastJsError: string | null;
  apiErrors: number;
  lastApiError: string | null;
  /** 鮮度判定で破棄した EEW の件数（SEISMO-006） */
  eewDiscarded: number;
  lastEewDiscard: string | null;
  totalEvents: number;
  history: DataEvent[];
  lastUpdateAtMs: number | null;
  kyoshinLagSec: number | null;
  lostFrames: number;
  procLastMs: number | null;
  procAvgMs: number;
  procMaxMs: number;
  memMB: number | null;
  memMinMB: number | null;
  memMaxMB: number | null;
}
const s = {
  startedAtMs: null as number | null,
  framesInWindow: 0,
  windowStartMs: 0,
  frameDeltaSumMs: 0,
  fps: 0,
  minFps: null as number | null,
  fpsWindows: 0,
  fpsSum: 0,
  frameAvgMs: 0,
  frameMaxMs: 0,
  fpsDrops: 0,
  lastDropAtMs: null as number | null,
  jsErrors: 0,
  lastJsError: null as string | null,
  apiErrors: 0,
  lastApiError: null as string | null,
  eewDiscarded: 0,
  lastEewDiscard: null as string | null,
  totalEvents: 0,
  history: [] as DataEvent[],
  lastUpdateAtMs: null as number | null,
  kyoshinLagSec: null as number | null,
  lostFrames: 0,
  procLastMs: null as number | null,
  procSumMs: 0,
  procCount: 0,
  procMaxMs: 0,
  memMB: null as number | null,
  memMinMB: null as number | null,
  memMaxMB: null as number | null,
};
let running = false;
let rafId = 0;
let lastRafMs = 0;
let onError: ((e: ErrorEvent) => void) | null = null;
let onRejection: ((e: PromiseRejectionEvent) => void) | null = null;
function sampleMemory() {
  const mem = (performance as unknown as {
    memory?: {
      usedJSHeapSize: number;
    };
  }).memory;
  if (!mem) {
    s.memMB = null;
    return;
  }
  const mb = mem.usedJSHeapSize / (1024 * 1024);
  s.memMB = mb;
  s.memMinMB = s.memMinMB === null ? mb : Math.min(s.memMinMB, mb);
  s.memMaxMB = s.memMaxMB === null ? mb : Math.max(s.memMaxMB, mb);
}
function tick(nowMs: number) {
  if (!running)
    return;
  if (lastRafMs > 0) {
    const delta = nowMs - lastRafMs;
    if (delta > 0 && delta < 10000) {
      s.frameDeltaSumMs += delta;
      s.frameMaxMs = Math.max(s.frameMaxMs, delta);
    }
  }
  lastRafMs = nowMs;
  s.framesInWindow += 1;
  if (s.windowStartMs === 0)
    s.windowStartMs = nowMs;
  if (nowMs - s.windowStartMs >= 1000) {
    const elapsed = (nowMs - s.windowStartMs) / 1000;
    s.fps = s.framesInWindow / elapsed;
    s.frameAvgMs = s.framesInWindow > 0 ? s.frameDeltaSumMs / s.framesInWindow : 0;
    s.minFps = s.minFps === null ? s.fps : Math.min(s.minFps, s.fps);
    s.fpsSum += s.fps;
    s.fpsWindows += 1;
    if (s.fps < 30) {
      s.fpsDrops += 1;
      s.lastDropAtMs = Date.now();
    }
    s.framesInWindow = 0;
    s.frameDeltaSumMs = 0;
    s.windowStartMs = nowMs;
    sampleMemory();
  }
  rafId = requestAnimationFrame(tick);
}
export function startMetrics(): () => void {
  if (running)
    return () => { };
  running = true;
  s.startedAtMs = Date.now();
  s.windowStartMs = 0;
  lastRafMs = 0;
  sampleMemory();
  onError = (e: ErrorEvent) => { s.jsErrors += 1; s.lastJsError = e.message || 'error'; };
  onRejection = (e: PromiseRejectionEvent) => {
    s.jsErrors += 1;
    s.lastJsError = e.reason instanceof Error ? e.reason.message : String(e.reason ?? 'unhandledrejection');
  };
  window.addEventListener('error', onError);
  window.addEventListener('unhandledrejection', onRejection);
  rafId = requestAnimationFrame(tick);
  return () => {
    running = false;
    cancelAnimationFrame(rafId);
    if (onError)
      window.removeEventListener('error', onError);
    if (onRejection)
      window.removeEventListener('unhandledrejection', onRejection);
    onError = null;
    onRejection = null;
  };
}
export function recordDataEvent(kind: string, atMs: number, inHistory = true) {
  s.totalEvents += 1;
  s.lastUpdateAtMs = atMs;
  if (inHistory) {
    s.history = [{ atMs, kind }, ...s.history].slice(0, 20);
  }
}
export function recordKyoshinFrame(atMs: number, receivedAtMs: number, gapFrames: number) {
  s.kyoshinLagSec = Math.max(0, (receivedAtMs - atMs) / 1000);
  if (gapFrames > 0)
    s.lostFrames += gapFrames;
}
export function recordProcessing(ms: number) {
  if (!Number.isFinite(ms) || ms < 0)
    return;
  s.procLastMs = ms;
  s.procSumMs += ms;
  s.procCount += 1;
  s.procMaxMs = Math.max(s.procMaxMs, ms);
}
export function recordApiError(source: string) {
  s.apiErrors += 1;
  s.lastApiError = source;
}
export function recordEewDiscard(reason: string, clockSynced: boolean) {
  s.eewDiscarded += 1;
  s.lastEewDiscard = `${reason}（時計${clockSynced ? '同期済み' : '未同期'}）`;
}
export function getMetricsSnapshot(): MetricsSnapshot {
  return {
    startedAtMs: s.startedAtMs,
    fps: s.fps,
    minFps: s.minFps,
    avgFps: s.fpsWindows > 0 ? s.fpsSum / s.fpsWindows : 0,
    frameAvgMs: s.frameAvgMs,
    frameMaxMs: s.frameMaxMs,
    fpsDrops: s.fpsDrops,
    lastDropAtMs: s.lastDropAtMs,
    jsErrors: s.jsErrors,
    lastJsError: s.lastJsError,
    apiErrors: s.apiErrors,
    lastApiError: s.lastApiError,
    eewDiscarded: s.eewDiscarded,
    lastEewDiscard: s.lastEewDiscard,
    totalEvents: s.totalEvents,
    history: [...s.history],
    lastUpdateAtMs: s.lastUpdateAtMs,
    kyoshinLagSec: s.kyoshinLagSec,
    lostFrames: s.lostFrames,
    procLastMs: s.procLastMs,
    procAvgMs: s.procCount > 0 ? s.procSumMs / s.procCount : 0,
    procMaxMs: s.procMaxMs,
    memMB: s.memMB,
    memMinMB: s.memMinMB,
    memMaxMB: s.memMaxMB,
  };
}
