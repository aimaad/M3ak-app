import { estimateProgress, expectedAnalysisMs, progressStep, WAITING_CAP } from '../analysis-progress';

describe('progression de l\'analyse (estimation)', () => {
  it('enregistrement des relevés : petit pourcentage de départ', () => {
    expect(estimateProgress({ saving: true, analysisElapsedMs: 0, expectedMs: 20000 })).toBe(5);
  });
  it('avance régulièrement, ralentit, et n\'atteint jamais 100 % avant la fin réelle', () => {
    const at = (t: number) => estimateProgress({ saving: false, analysisElapsedMs: t, expectedMs: 20000 });
    expect(at(0)).toBe(10);
    expect(at(10000)).toBeGreaterThan(at(5000));
    expect(at(20000)).toBeGreaterThan(45);
    expect(at(20000)).toBeLessThan(60);
    expect(at(40000)).toBeGreaterThan(70);
    expect(at(10 * 60 * 1000)).toBe(WAITING_CAP);
    expect(at(10 * 60 * 1000)).toBeLessThan(100);
  });
  it('temps négatif ou durée attendue nulle : jamais de valeur absurde', () => {
    expect(estimateProgress({ saving: false, analysisElapsedMs: -50, expectedMs: 0 })).toBeGreaterThanOrEqual(10);
    expect(estimateProgress({ saving: false, analysisElapsedMs: 5, expectedMs: 0 })).toBeLessThanOrEqual(WAITING_CAP);
  });
  it('durée habituelle : plus de photos, plus long', () => {
    expect(expectedAnalysisMs(16)).toBeGreaterThan(expectedAnalysisMs(4));
    expect(expectedAnalysisMs(-3)).toBe(8000);
  });
  it('étape décrite à l\'employé', () => {
    expect(progressStep(5)).toBe('saving');
    expect(progressStep(30)).toBe('photos');
    expect(progressStep(80)).toBe('report');
  });
});
