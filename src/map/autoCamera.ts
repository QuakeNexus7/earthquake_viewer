/** 揺れ検出点を追う簡易自動カメラ。座標は地図座標、倍率は「画面px ÷ 地図座標」。 */
export const CAMERA = {
  LERP: 0.08,            // 30fps 時の補間係数
  MARGIN: 1.3,
  MIN_RECT_DIV: 10,      // 矩形の最小サイズ = 全体表示範囲 ÷ これ
  MOVE_THRESHOLD: 0.1,   // 画面に対する中心のずれ
  SCALE_THRESHOLD: 0.15,
  MAX_SCALE_RATIO: 8,
  MANUAL_HOLD_MS: 15000,
  EMPTY_HOME_MS: 10000,
  PERIOD_MS: 1000,
  STRONG_MAX: 4.5,
  WEAK_MIN: 3.0,
};

export interface View { x: number; y: number; k: number }
export interface CameraState {
  now: View;
  goal: View;
  hasGoal: boolean;
  manualAt: number;
  emptySince: number | null;
}
export interface Screen { w: number; h: number }
export interface Area { x: number; y: number; width: number; height: number } // x, y は中心

export const createCamera = (v: View): CameraState =>
  ({ now: { ...v }, goal: { ...v }, hasGoal: false, manualAt: -Infinity, emptySince: null });

export function selectPoints<T extends { value: number }>(pts: T[]): T[] {
  const max = Math.max(-Infinity, ...pts.map((p) => p.value));
  return max >= CAMERA.STRONG_MAX ? pts : pts.filter((p) => p.value >= CAMERA.WEAK_MIN);
}

/** 全体表示に戻る目標を採用判定にかけたときは true。 */
export function fit(c: CameraState, pts: { x: number; y: number }[], screen: Screen, home: Area, eew: boolean, t: number): boolean {
  let x1: number, x2: number, y1: number, y2: number;
  const isHome = pts.length === 0;
  if (isHome) {
    c.emptySince ??= t;
    if (eew || t - c.emptySince < CAMERA.EMPTY_HOME_MS) return false;
    x1 = home.x - home.width / 2; x2 = home.x + home.width / 2;
    y1 = home.y - home.height / 2; y2 = home.y + home.height / 2;
  } else {
    c.emptySince = null;
    x1 = Math.min(...pts.map((p) => p.x)); x2 = Math.max(...pts.map((p) => p.x));
    y1 = Math.min(...pts.map((p) => p.y)); y2 = Math.max(...pts.map((p) => p.y));
  }
  const w = Math.max(x2 - x1, home.width / CAMERA.MIN_RECT_DIV) * CAMERA.MARGIN;
  const h = Math.max(y2 - y1, home.height / CAMERA.MIN_RECT_DIV) * CAMERA.MARGIN;
  const min = Math.min(screen.w / home.width, screen.h / home.height);
  const cand: View = {
    x: (x1 + x2) / 2, y: (y1 + y2) / 2,
    k: Math.min(min * CAMERA.MAX_SCALE_RATIO, Math.max(min, Math.min(screen.w / w, screen.h / h))),
  };
  const base = c.hasGoal ? c.goal : c.now;
  if (Math.abs(cand.x - base.x) * base.k > screen.w * CAMERA.MOVE_THRESHOLD
    || Math.abs(cand.y - base.y) * base.k > screen.h * CAMERA.MOVE_THRESHOLD
    || Math.abs(cand.k - base.k) / base.k > CAMERA.SCALE_THRESHOLD) {
    c.goal = cand;
    c.hasGoal = true;
  }
  return isHome;
}

export function step(c: CameraState, dtSec: number): void {
  if (!c.hasGoal) return;
  const a = 1 - Math.pow(1 - CAMERA.LERP, 30 * dtSec);
  const n = c.now, g = c.goal;
  n.x += (g.x - n.x) * a; n.y += (g.y - n.y) * a; n.k += (g.k - n.k) * a;
  if (Math.abs(g.x - n.x) * n.k < 1 && Math.abs(g.y - n.y) * n.k < 1 && Math.abs(g.k - n.k) / g.k < 0.01) {
    c.now = { ...g };
    c.hasGoal = false;
  }
}
