import type { KyoshinReading } from './kyoshin';

// ===== 揺れ検知 v2.1.0 =====
// 観測点ごとに、強震モニターの値 x_t(1秒ごと)の変化量 |x_t - x_{t-1}| から判定する。
//   H(u)   = 1 (u > 0) / 0 (u <= 0)
//   J_t    = max(|Δx_t|, 直近3個の|Δx|の平均)
//   S_t    = 直近5個の|Δx|の平均
//   B_t    = 平常時のゆれ幅(6〜25個前の|Δx|の平均 20個)。検知中・クールダウン中は固定
//   T_t    = H(J_t - θ_jump) · H(S_t - max(θ_on, α_on·B_t))     … 開始条件
//   Q_t    = H(max(θ_off, α_off·B_t) - S_t)                     … 静穏条件
//   h_t    = 開始時に K_hold、検知中かつ静穏のたびに1ずつ減る
//   A_t    = 検知中フラグ(T=1 / h>0 / 検知中で静穏でない間 → 1)
//   c_t    = 検知が終わったあとのクールダウン(25フレーム)

// ---- 式に出てくる定数(式の中で値が指定されていないものは、ここで調整する) ----
export const SHAKE_THETA_JUMP = 0.3;   // θ_jump: 1回の急な変化の下限(震度階)
export const SHAKE_THETA_ON = 0.15;    // θ_on  : 開始の下限(5個平均の変化量)
export const SHAKE_ALPHA_ON = 3;       // α_on  : 開始は平常幅B の何倍か
export const SHAKE_THETA_OFF = 0.05;   // θ_off : 静穏の下限
export const SHAKE_ALPHA_OFF = 1.5;    // α_off : 静穏は平常幅B の何倍以下か
export const SHAKE_K_HOLD = 10;        // K_hold: 開始後に最低限続ける静穏フレーム数
export const SHAKE_COOLDOWN = 25;      // c_t の初期値(式の 25)
// ---- 式の窓幅 ----
const J_WINDOW = 3;
const S_WINDOW = 5;
const B_FROM = 6;
const B_TO = 25;
const HISTORY = B_TO + 1; // 保持する|Δx|の個数(k = 0..25)。起動直後はこれが溜まるまで検知を始めない
// ---- 観測点が消えたときの扱い(従来どおり) ----
export const SHAKE_STALE_MS = 5000;
// フレーム時刻は強震モニタが返した値ではなく「要求した時刻」（data/kyoshinSource.ts）。画像の実時刻との差は未検証のため、
// 観測点の消失（stale）判定には最大 1 フレーム分（1 秒）の時刻の不確かさを見込む（API-001 / CODE-022）。
export const FRAME_TIME_UNCERTAINTY_MS = 1000;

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

const H = (u: number): 0 | 1 => (u > 0 ? 1 : 0);

interface StationState {
  reading: KyoshinReading;
  prevX: number | null;
  diffs: number[];      // diffs[k] = |x_{t-k} - x_{t-k-1}|(新しい順)
  A: 0 | 1;             // A_{t-1}
  h: number;            // h_{t-1}
  c: number;            // c_{t-1}
  B: number;            // B_{t-1}
  peakValue: number;
  triggeredAtMs: number | null;
  lastSeenMs: number;
}

const newState = (reading: KyoshinReading, atMs: number): StationState => ({
  reading, prevX: null, diffs: [], A: 0, h: 0, c: 0, B: 0,
  peakValue: reading.value, triggeredAtMs: null, lastSeenMs: atMs,
});

export class ShakeDetector {
  private states = new Map<string, StationState>();
  private lastFrameMs = -Infinity;
  private lastSnapshot: ShakeDetectionSnapshot | null = null;

  update(readings: KyoshinReading[], atMs: number): ShakeDetectionSnapshot {
    // 同じ時刻のフレームは数えない(同じ画像を2回数えない)
    if (this.lastSnapshot && atMs <= this.lastFrameMs) {
      return { ...this.lastSnapshot, newlyTriggered: [] };
    }
    this.lastFrameMs = atMs;
    const snapshot = this.compute(readings, atMs);
    this.lastSnapshot = snapshot;
    return snapshot;
  }

  private step(s: StationState, x: number, atMs: number): boolean {
    const d = s.prevX === null ? 0 : Math.abs(x - s.prevX);
    s.prevX = x;
    s.diffs.unshift(d);
    if (s.diffs.length > HISTORY) s.diffs.length = HISTORY;
    const g = (k: number) => s.diffs[k] ?? 0; // 履歴が足りない分は変化なし(0)として扱う
    const mean = (from: number, to: number) => {
      let sum = 0;
      for (let k = from; k <= to; k++) sum += g(k);
      return sum / (to - from + 1);
    };
    const J = Math.max(g(0), mean(0, J_WINDOW - 1));
    const S = mean(0, S_WINDOW - 1);
    // B_t: 検知中(A_{t-1}=1)かクールダウン中(c_{t-1}>0)は前の値で固定
    const B = (s.A === 1 || s.c > 0) ? s.B : mean(B_FROM, B_TO);
    // 平常幅 B がまだ測れていない起動直後(履歴が26個未満)は開始させない(ゆらぎの大きい観測点が検知に張り付くのを防ぐ)
    const warm = s.diffs.length >= HISTORY;
    const T = warm ? H(J - SHAKE_THETA_JUMP) * H(S - Math.max(SHAKE_THETA_ON, SHAKE_ALPHA_ON * B)) : 0;
    const Q = H(Math.max(SHAKE_THETA_OFF, SHAKE_ALPHA_OFF * B) - S);
    let h: number;
    if (s.A === 0 && T === 1) h = SHAKE_K_HOLD;
    else if (s.A === 1 && Q === 1) h = Math.max(0, s.h - 1);
    else h = s.h;
    const A: 0 | 1 = T === 1 || h > 0 || (s.A === 1 && Q === 0) ? 1 : 0;
    let c: number;
    if (A === 1) c = 0;
    else if (s.A === 1) c = SHAKE_COOLDOWN;
    else if (s.c > 0) c = Math.max(0, s.c - 1);
    else c = 0;

    const rising = s.A === 0 && A === 1;
    if (A === 1) {
      s.peakValue = rising ? x : Math.max(s.peakValue, x);
      if (rising) s.triggeredAtMs = atMs;
    } else {
      s.triggeredAtMs = null;
      s.peakValue = x;
    }
    s.A = A; s.h = h; s.c = c; s.B = B;
    return rising;
  }

  private compute(readings: KyoshinReading[], atMs: number): ShakeDetectionSnapshot {
    const newlyTriggered: ActiveShakeStation[] = [];
    const seen = new Set<string>();
    for (const reading of readings) {
      if (!Number.isFinite(reading.value)) continue;
      seen.add(reading.code);
      const state = this.states.get(reading.code) ?? newState(reading, atMs);
      state.reading = reading;
      state.lastSeenMs = atMs;
      const rising = this.step(state, reading.value, atMs);
      if (rising) newlyTriggered.push({ ...reading, peakValue: state.peakValue, triggeredAtMs: atMs });
      this.states.set(reading.code, state);
    }
    for (const [code, state] of this.states) {
      if (!seen.has(code) && atMs - state.lastSeenMs >= SHAKE_STALE_MS + FRAME_TIME_UNCERTAINTY_MS) {
        // 観測点が消えたら全状態を初期化(古い値との差分を取らない)
        Object.assign(state, newState(state.reading, state.lastSeenMs), { peakValue: 0 });
      }
      if (state.A === 0 && atMs - state.lastSeenMs >= SHAKE_STALE_MS * 2 + FRAME_TIME_UNCERTAINTY_MS) {
        this.states.delete(code);
      }
    }
    const activeStations: ActiveShakeStation[] = [];
    for (const state of this.states.values()) {
      if (state.A === 0 || state.triggeredAtMs === null) continue;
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
