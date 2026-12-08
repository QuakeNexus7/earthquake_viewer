// @vitest-environment jsdom
// Phase 7: UI / アクセシビリティ / パフォーマンス（UI-001/002/003/004, CODE-035, PERF-002/003）
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { Profiler, useRef, useState } from 'react';
import { readFileSync } from 'node:fs';
import { createClock, useWallClock } from '../src/data/useClock';
import { useDialogFocus } from '../src/components/useDialogFocus';
import { StartupNotice } from '../src/components/StartupNotice';
import { UpdateDialog } from '../src/components/UpdateWatcher';
import { SettingsPanel } from '../src/components/SettingsPanel';
import { PaneMap } from '../src/components/PaneMap';
import { mapAriaLabel } from '../src/calc/mapSummary';
import { DEFAULTS } from '../src/settings/settings';
import { INTENSITY_COLORS, TSUNAMI_COLORS, badgeStyle, contrastRatio, LEGIBILITY_OUTLINE } from '../src/constants/colors';

afterEach(() => { cleanup(); vi.useRealTimers(); vi.unstubAllGlobals(); });
const read = (p: string) => readFileSync(p, 'utf-8');

describe('PERF-003 時刻 state の隔離', () => {
  beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(new Date('2026-12-07T10:00:00+09:00')); });

  it('createClock: 購読者がいる間だけタイマーが動き、共有される', () => {
    let t = 0;
    const c = createClock(100, () => t);
    expect(vi.getTimerCount()).toBe(0);
    const f1 = vi.fn(); const f2 = vi.fn();
    const u1 = c.subscribe(f1); const u2 = c.subscribe(f2);
    expect(vi.getTimerCount()).toBe(1);
    t = 100; vi.advanceTimersByTime(100);
    expect(f1).toHaveBeenCalledTimes(1); expect(f2).toHaveBeenCalledTimes(1);
    expect(c.getSnapshot()).toBe(100);
    u1(); expect(vi.getTimerCount()).toBe(1);
    u2(); expect(vi.getTimerCount()).toBe(0);
  });

  it('時刻を購読する子だけが再レンダリングされ、親は 10Hz×1 秒でも再レンダリングされない', () => {
    let parentRenders = 0;
    let childRenders = 0;
    function Clock() { const w = useWallClock(100); childRenders += 1; return <span data-testid="t">{w}</span>; }
    function Parent() { parentRenders += 1; return <div><Clock/></div>; }
    render(<Profiler id="p" onRender={() => { }}><Parent/></Profiler>);
    const p0 = parentRenders;
    const before = screen.getByTestId('t').textContent;
    for (let i = 0; i < 10; i++) act(() => { vi.advanceTimersByTime(100); });
    expect(parentRenders).toBe(p0);
    expect(childRenders).toBeGreaterThanOrEqual(10);
    expect(screen.getByTestId('t').textContent).not.toBe(before);
  });

  it('App ルートに時刻 state が残っていない（静的ガード）', () => {
    const app = read('src/App.tsx');
    expect(app).not.toMatch(/setWall\(|setNow\(|\[wall, setWall\]|\[now, setNow\]/);
    expect(app).toContain('<LiveMapView');
    expect(app).toContain('memo(function HistoryList');
  });
});

describe('UI-003 ダイアログのフォーカス管理', () => {
  function Harness() {
    const [open, setOpen] = useState(false);
    return (<div>
      <button data-testid="opener" onClick={() => setOpen(true)}>開く</button>
      {open && <Dlg onClose={() => setOpen(false)}/>}
    </div>);
  }
  function Dlg({ onClose }: { onClose: () => void }) {
    const ref = useRef<HTMLDivElement>(null);
    useDialogFocus(ref);
    return (<div ref={ref} role="dialog"><button data-testid="a">A</button><button data-testid="b">B</button><button data-testid="close" onClick={onClose}>閉じる</button></div>);
  }

  it('初期フォーカス・Tab 循環・閉じたあとの復帰', () => {
    render(<Harness/>);
    const opener = screen.getByTestId('opener');
    opener.focus();
    fireEvent.click(opener);
    expect(document.activeElement).toBe(screen.getByTestId('a'));
    // 最後の要素で Tab → 先頭へ
    screen.getByTestId('close').focus();
    fireEvent.keyDown(document, { key: 'Tab' });
    expect(document.activeElement).toBe(screen.getByTestId('a'));
    // 先頭で Shift+Tab → 最後へ
    fireEvent.keyDown(document, { key: 'Tab', shiftKey: true });
    expect(document.activeElement).toBe(screen.getByTestId('close'));
    // ダイアログの外にフォーカスがあっても中へ戻される
    opener.focus();
    fireEvent.keyDown(document, { key: 'Tab' });
    expect(document.activeElement).toBe(screen.getByTestId('a'));
    // 閉じたら開いた要素へ
    fireEvent.click(screen.getByTestId('close'));
    expect(document.activeElement).toBe(opener);
  });

  it('StartupNotice: 初期フォーカスは OK ボタン、閉じたら元の要素へ復帰', () => {
    const outside = document.createElement('button');
    document.body.appendChild(outside);
    outside.focus();
    const onClose = vi.fn();
    const { unmount } = render(<StartupNotice onClose={onClose}/>);
    expect((document.activeElement as HTMLElement).className).toContain('notice-ok');
    expect(screen.getByRole('dialog').getAttribute('aria-modal')).toBe('true');
    unmount();
    expect(document.activeElement).toBe(outside);
    outside.remove();
  });

  it('UpdateDialog: 初期フォーカスは「今すぐ」、「後で」でコールバック', () => {
    const onLater = vi.fn();
    render(<UpdateDialog onLater={onLater}/>);
    expect((document.activeElement as HTMLElement).className).toContain('update-ok');
    fireEvent.click(screen.getByText('後で'));
    expect(onLater).toHaveBeenCalled();
  });

  it('SettingsPanel: role=dialog、初期フォーカスは閉じるボタン', () => {
    render(<SettingsPanel settings={{ ...DEFAULTS } as never} onChange={() => { }} onPreviewSound={() => { }} dev={{}} onDev={() => { }} onClose={() => { }}/>);
    const d = screen.getByRole('dialog', { name: '設定' });
    expect(d.getAttribute('aria-modal')).toBe('true');
    expect((document.activeElement as HTMLElement).className).toContain('close');
  });

  it('SettingsPanel: データ出典・ライセンスが表示され、出典不明は「出典確認中」', () => {
    render(<SettingsPanel settings={{ ...DEFAULTS } as never} onChange={() => { }} onPreviewSound={() => { }} dev={{}} onDev={() => { }} onClose={() => { }}/>);
    expect(screen.getByText('データ出典・ライセンス')).toBeTruthy();
    expect(screen.getAllByText('出典確認中').length).toBeGreaterThan(0);
    expect(screen.getByText(/SIL OPEN FONT LICENSE Version 1.1/)).toBeTruthy();
  });
});

describe('UI-001 地図の代替テキスト', () => {
  it('EEW: 震央と予想最大震度、複数件なら件数', () => {
    const s = mapAriaLabel({ mode: 'eew', epicenterName: '熊本県熊本地方', maxIntensityLabel: '5強', eewCount: 2 });
    expect(s).toContain('緊急地震速報（ほか1件）');
    expect(s).toContain('震央 熊本県熊本地方');
    expect(s).toContain('予想最大震度 5強');
  });
  it('独自検知は公式の緊急地震速報ではないと明示し、「緊急地震速報」を見出しにしない', () => {
    const s = mapAriaLabel({ mode: 'local', epicenterName: '推定位置' });
    expect(s).toContain('独自検知・参考情報');
    expect(s).toContain('公式の緊急地震速報ではありません');
    expect(s.startsWith('地図（緊急地震速報')).toBe(false);
  });
  it('地震情報・待機・津波（更新停止の警告付き）', () => {
    expect(mapAriaLabel({ mode: 'info', epicenterName: '宮城県沖', maxIntensityLabel: '4' })).toBe('地図（地震情報）：震央 宮城県沖、最大震度 4');
    expect(mapAriaLabel({ mode: 'idle' })).toContain('日本周辺');
    const t = mapAriaLabel({ mode: 'idle', tsunamiLabel: '津波警報 発表', tsunamiStale: true });
    expect(t).toContain('津波：津波警報 発表');
    expect(t).toContain('更新が止まっています');
  });
  it('MapView の Canvas 容器に role="img" と aria-label が付く（静的）', () => {
    expect(read('src/components/MapView.tsx')).toMatch(/<div role="img" aria-label=\{ariaLabel\}[^>]*><MapCanvas/);
  });
});

describe('UI-004 視覚効果を減らす', () => {
  const mm = (matches: boolean) => vi.stubGlobal('matchMedia', (q: string) => ({ matches, media: q, addEventListener() { }, removeEventListener() { } }));
  it('CSS に prefers-reduced-motion の抑止ルールがある', () => {
    const css = read('src/App.css');
    const m = css.match(/@media \(prefers-reduced-motion: reduce\) \{[\s\S]*?\n\}/);
    expect(m).toBeTruthy();
    expect(m![0]).toContain('animation: none');
    expect(m![0]).toContain('.pane-progress { display: none; }');
  });
  it('自動スライド: 通常は動き、reduce の間は止まる（タイトル・進行表示が出ない）', () => {
    const args = { index: 1, slideshow: true, slideSec: 5, defaults: { radar: true, risk: 'なし', amedas: 'なし' } as never, render: () => null };
    mm(false);
    const a = render(<PaneMap {...args}/>);
    expect(a.container.querySelector('.pane-title')).toBeTruthy();
    a.unmount();
    mm(true);
    const b = render(<PaneMap {...args}/>);
    expect(b.container.querySelector('.pane-title')).toBeNull();
  });
});

describe('UI-002 コントラスト', () => {
  it('指摘された 3 組の比率', () => {
    expect(contrastRatio('#FFFFFF', '#0090FF')).toBeCloseTo(3.26, 1);
    expect(contrastRatio('#FFFFFF', '#FF2800')).toBeCloseTo(3.78, 1);
    expect(contrastRatio('#FFFFFF', '#C800FF')).toBeCloseTo(4.29, 1);
  });
  it('AA 未満の配色は 3 組のみ（新しい低コントラスト配色が増えたら落ちる）', () => {
    const low = [...Object.entries(INTENSITY_COLORS), ...Object.entries(TSUNAMI_COLORS)]
      .filter(([, c]) => contrastRatio(c.fg, c.bg) < 4.5)
      .map(([k, c]) => `${k}:${c.bg}`).sort();
    expect(low).toEqual(['6弱:#FF2800', '大津波警報 発表:#C800FF', '津波予報:#0090FF', '津波警報 発表:#FF2800'].sort());
  });
  it('小さいラベル用 badgeStyle: AA 未満にだけ縁取りを付け、色は変えない', () => {
    const warn = badgeStyle(TSUNAMI_COLORS['津波警報 発表']);
    expect(warn.background).toBe('#FF2800');
    expect(warn.textShadow).toBe(LEGIBILITY_OUTLINE);
    expect(badgeStyle(TSUNAMI_COLORS['津波注意報 発表']).textShadow).toBeUndefined();
  });
  it('津波パネルの青い文字は AA を満たす別色にしている（線の色は標準色のまま）', () => {
    const css = read('src/App.css');
    const m = css.match(/--tq-blue-text:(#[0-9A-Fa-f]{6})/)!;
    expect(contrastRatio('#FFFFFF', m[1])).toBeGreaterThanOrEqual(4.5);
    expect(css).toContain('--tq-blue:#0090FF');
  });
});

describe('CODE-035 / PERF-002 ビルド構成', () => {
  it('テスト機能は DEV のときだけ組み込まれる', () => {
    expect(read('src/App.tsx')).toContain('testTools={!import.meta.env.DEV ? undefined : (<TestPanel');
  });
  it('fonts.css は CSS の @import ではなく link で読む', () => {
    expect(read('src/index.css')).not.toMatch(/@import/);
    expect(read('index.html')).toContain('<link rel="stylesheet" href="/src/assets/fonts/fonts.css"');
  });
  it('観測点の最大座標はモジュール初期化時に 1 回だけ計算する（CODE-023 / PERF-004）', () => {
    const src = read('src/data/kyoshinSource.ts');
    expect(src).not.toMatch(/Math\.max\(\.\.\.KYOSHIN_POINTS/);
    expect(src).toContain('const MAX_X = KYOSHIN_POINTS.reduce');
  });
});
