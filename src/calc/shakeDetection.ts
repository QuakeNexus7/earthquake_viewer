import type { KyoshinReading } from './kyoshin';
export const SHAKE_TRIGGER_ON = 0.5;
export const SHAKE_TRIGGER_OFF = 0.2;
export const SHAKE_TRIGGER_ON_FRAMES = 2;
export const SHAKE_TRIGGER_OFF_MS = 10000;
export const SHAKE_STALE_MS = 5000;
export interface ActiveShakeStation extends KyoshinReading {
  peakValue: number;
  triggeredAtMs: number;
}
export interface ShakeDetectionSnapshot {
  detected: boolean;
  activeStations: ActiveShakeStation[];
  newlyTriggered: ActiveShakeStation[];
  startedAtMs: number | null;
}
export class ShakeDetector {
  private states = new Map<string, {
    reading: KyoshinReading;
    aboveFrames: number;
    belowSinceMs: number | null;
    triggeredAtMs: number | null;
    peakValue: number;
    lastSeenMs: number;
  }>();
  private lastFrameMs = -Infinity;
  private lastSnapshot: ShakeDetectionSnapshot | null = null;
  update(readings: KyoshinReading[], atMs: number): ShakeDetectionSnapshot {
    if (this.lastSnapshot && atMs <= this.lastFrameMs) {
      return { ...this.lastSnapshot, newlyTriggered: [] };
    }
    this.lastFrameMs = atMs;
    const snapshot = this.compute(readings, atMs);
    this.lastSnapshot = snapshot;
    return snapshot;
  }
  private compute(readings: KyoshinReading[], atMs: number): ShakeDetectionSnapshot {
    const newlyTriggered: ActiveShakeStation[] = [];
    const seen = new Set<string>();
    for (const reading of readings) {
      if (!Number.isFinite(reading.value))
        continue;
      seen.add(reading.code);
      const state = this.states.get(reading.code) ?? {
        reading,
        aboveFrames: 0,
        belowSinceMs: null,
        triggeredAtMs: null,
        peakValue: reading.value,
        lastSeenMs: atMs,
      };
      state.reading = reading;
      state.lastSeenMs = atMs;
      if (reading.value >= SHAKE_TRIGGER_ON) {
        state.aboveFrames += 1;
        state.belowSinceMs = null;
        state.peakValue = Math.max(state.peakValue, reading.value);
        if (state.triggeredAtMs === null && state.aboveFrames >= SHAKE_TRIGGER_ON_FRAMES) {
          state.triggeredAtMs = atMs;
          newlyTriggered.push({ ...reading, peakValue: state.peakValue, triggeredAtMs: atMs });
        }
      }
      else {
        state.aboveFrames = 0;
        if (state.triggeredAtMs !== null && reading.value < SHAKE_TRIGGER_OFF) {
          state.belowSinceMs ??= atMs;
          if (atMs - state.belowSinceMs >= SHAKE_TRIGGER_OFF_MS) {
            state.triggeredAtMs = null;
            state.belowSinceMs = null;
            state.peakValue = reading.value;
          }
        }
        else if (reading.value >= SHAKE_TRIGGER_OFF) {
          state.belowSinceMs = null;
        }
      }
      this.states.set(reading.code, state);
    }
    for (const [code, state] of this.states) {
      if (!seen.has(code) && atMs - state.lastSeenMs >= SHAKE_STALE_MS) {
        state.triggeredAtMs = null;
        state.belowSinceMs = null;
        state.aboveFrames = 0;
        state.peakValue = 0;
      }
      if (state.triggeredAtMs === null && atMs - state.lastSeenMs >= SHAKE_STALE_MS * 2) {
        this.states.delete(code);
      }
    }
    const activeStations: ActiveShakeStation[] = [];
    for (const state of this.states.values()) {
      if (state.triggeredAtMs === null)
        continue;
      activeStations.push({
        ...state.reading,
        value: state.reading.value,
        peakValue: state.peakValue,
        triggeredAtMs: state.triggeredAtMs,
      });
    }
    activeStations.sort((a, b) => b.peakValue - a.peakValue);
    return {
      detected: activeStations.length > 0,
      activeStations,
      newlyTriggered,
      startedAtMs: activeStations.length ? Math.min(...activeStations.map((s) => s.triggeredAtMs)) : null,
    };
  }
  reset() {
    this.states.clear();
    this.lastFrameMs = -Infinity;
    this.lastSnapshot = null;
  }
}
