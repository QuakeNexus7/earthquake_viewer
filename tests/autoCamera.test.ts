import { describe, expect, it } from 'vitest';
import { CAMERA, createCamera, fit, selectPoints, step } from '../src/map/autoCamera';

const screen = { w: 1000, h: 800 };
const home = { x: 500, y: 400, width: 1000, height: 800 };
const cam = () => createCamera({ x: 500, y: 400, k: 1 });
const run = (c: ReturnType<typeof cam>) => { for (let i = 0; i < 300; i++) step(c, 1 / 30); };

describe('autoCamera', () => {
  it('複数点が画面に収まる', () => {
    const c = cam();
    fit(c, [{ x: 100, y: 100 }, { x: 300, y: 260 }], screen, home, false, 0); run(c);
    expect(Math.abs(100 - c.now.x) * c.now.k).toBeLessThan(500);
    expect(Math.abs(100 - c.now.y) * c.now.k).toBeLessThan(400);
    expect(c.now.k).toBeGreaterThan(1);
  });
  it('1点でも倍率が発散しない', () => {
    const c = cam();
    fit(c, [{ x: 200, y: 200 }], screen, home, false, 0); run(c);
    expect(c.now.k).toBeCloseTo(10 / CAMERA.MARGIN);
    expect(c.hasGoal).toBe(false);
  });
  it('空が10秒続くと全体表示、EEW中は戻らない', () => {
    const c = createCamera({ x: 200, y: 200, k: 5 });
    fit(c, [], screen, home, false, 0);
    fit(c, [], screen, home, false, 9999);
    expect(c.hasGoal).toBe(false);
    fit(c, [], screen, home, true, 10000);
    expect(c.hasGoal).toBe(false);
    fit(c, [], screen, home, false, 10000); run(c);
    expect(c.now).toEqual({ x: 500, y: 400, k: 1 });
  });
  it('対象点の境界', () => {
    expect(selectPoints([{ value: 4.5 }, { value: 1 }])).toHaveLength(2);
    expect(selectPoints([{ value: 4.4 }, { value: 3 }, { value: 2.9 }])).toHaveLength(2);
  });
});
