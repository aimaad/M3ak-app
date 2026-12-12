import type { SettlementLine } from '../api';
import { lateCoverage } from '../late-coverage';

const line = (kind: string, amount: number, over: Partial<SettlementLine> = {}): SettlementLine => ({
  id: kind + amount, kind: kind as SettlementLine['kind'], label: '', basis: null, findingId: null, amount, adjustedFrom: null, adjustReason: null,
  adjustReasonCode: null, removed: false, removedReasonCode: null, enabled: true, uncertain: false, enabledReason: null, ...over,
});

describe('lateCoverage', () => {
  it('pas de retard : rien à afficher', () => {
    expect(lateCoverage([line('dommage', 500)], 2000)).toBeNull();
  });
  it('la caution couvre le retard : montant restant', () => {
    expect(lateCoverage([line('retard', 950)], 2000)).toEqual({ late: 950, caution: 2000, covered: true, left: 1050, due: 0 });
  });
  it('la caution ne couvre pas : montant à payer en plus', () => {
    expect(lateCoverage([line('retard', 2500)], 2000)).toEqual({ late: 2500, caution: 2000, covered: false, left: 0, due: 500 });
  });
  it('règle « prolongation » comptée aussi ; lignes retirées ou désactivées ignorées', () => {
    const r = lateCoverage([line('prolongation', 600), line('retard', 300, { removed: true }), line('retard', 100, { enabled: false })], 1000);
    expect(r).toMatchObject({ late: 600, left: 400, covered: true });
  });
  it('la caution exacte couvre le retard (reste 0)', () => {
    expect(lateCoverage([line('retard', 1000)], 1000)).toMatchObject({ covered: true, left: 0, due: 0 });
  });
});
