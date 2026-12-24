import { closureChecklist, closureDone, closureTarget, paginate } from '../closure';

describe('dossier à clôturer', () => {
  it('tout est réglé : reste à confirmer la clôture définitive', () => {
    const items = closureChecklist({ settlementPending: false, depositHeld: false, balance: 0 });
    expect(closureDone(items)).toBe(true);
    expect(closureTarget(items)).toBe('cloture');
  });
  it('retenue en attente : écran de retenue ; caution à rendre : écran de clôture définitive', () => {
    expect(closureTarget(closureChecklist({ settlementPending: true, depositHeld: true, balance: 0 }))).toBe('retenue');
    expect(closureTarget(closureChecklist({ settlementPending: false, depositHeld: true, balance: 50 }))).toBe('cloture');
  });
  it('seul le paiement reste : on encaisse dans la fiche', () => {
    const items = closureChecklist({ settlementPending: false, depositHeld: false, balance: 120 });
    expect(closureDone(items)).toBe(false);
    expect(closureTarget(items)).toBe('paiement');
  });
});

describe('paginate', () => {
  const rows = Array.from({ length: 23 }, (_, i) => i);
  it('découpe par 10', () => {
    expect(paginate(rows, 1, 10)).toEqual({ rows: rows.slice(0, 10), page: 1, pages: 3 });
    expect(paginate(rows, 3, 10).rows).toEqual([20, 21, 22]);
  });
  it('ramène la page dans les bornes et gère une liste vide', () => {
    expect(paginate(rows, 9, 10).page).toBe(3);
    expect(paginate(rows, 0, 10).page).toBe(1);
    expect(paginate([], 1, 10)).toEqual({ rows: [], page: 1, pages: 1 });
  });
});
