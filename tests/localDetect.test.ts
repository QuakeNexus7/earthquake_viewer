import { describe, it, expect } from 'vitest';
import { FORECAST_SYNTH_LABEL, LOCAL_ESTIMATE_LABEL, localDetectHeading, type LocalDetectBasis } from '../src/calc/localDetect';

describe('SEISMO-009〜012 独自検知の見出し', () => {
  const bases: LocalDetectBasis[] = ['level', 'level100', 'plum', 'unknown'];
  it('「緊急地震速報」を含まず、「独自検知」「参考情報」で始まる/含む', () => {
    for (const b of bases) {
      const h = localDetectHeading(b);
      expect(h).not.toContain('緊急地震速報');
      expect(h.startsWith('独自検知')).toBe(true);
      expect(h).toContain('参考情報');
    }
  });
  it('レベル法は「相当」であること、震度換算であることが見出し自体に含まれる', () => {
    expect(localDetectHeading('level')).toContain('レベル法相当');
    expect(localDetectHeading('level')).toContain('震度換算');
    expect(localDetectHeading('plum')).toContain('PLUM法相当');
  });
  it('独自推定・独自計算の注記文言', () => {
    expect(LOCAL_ESTIMATE_LABEL).toBe('強震モニタからの独自推定（未検証・参考）');
    expect(FORECAST_SYNTH_LABEL).toContain('公式発表ではありません');
  });
});
