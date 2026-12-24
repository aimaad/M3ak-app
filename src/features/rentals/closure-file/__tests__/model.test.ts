import { canConfirmClosure, closureSteps, nextOpenStep, parseClosureState } from '../model';

const base = { rentalStatus: 'terminee', canAct: true, hasSettlement: true, settlementValidated: true, refundNeeded: false, refundedAt: null, refundMethod: null, refundedBy: null, dueNeeded: false, dueCollectedAt: null, dueMethod: null, balanceOk: true, closedAt: null, closedBy: null, toReturn: null, dueAmount: null, balance: null };

describe('clôture définitive : étapes', () => {
  it('caution à rendre : tant qu\u2019elle n\u2019est pas rendue, on ne peut pas confirmer', () => {
    const s = { ...base, refundNeeded: true, toReturn: 1500 };
    expect(canConfirmClosure(s)).toBe(false);
    expect(nextOpenStep(s)).toBe('refund');
    expect(canConfirmClosure({ ...s, refundedAt: '2027-03-10T10:00:00Z', refundMethod: 'especes' })).toBe(true);
  });
  it('dégâts au-dessus de la caution : le client doit payer avant la confirmation', () => {
    const s = { ...base, dueNeeded: true, dueAmount: 300 };
    expect(nextOpenStep(s)).toBe('due');
    expect(canConfirmClosure(s)).toBe(false);
    expect(canConfirmClosure({ ...s, dueCollectedAt: '2027-03-10T10:00:00Z', dueMethod: 'carte' })).toBe(true);
  });
  it('reste à encaisser : confirmation impossible', () => {
    expect(canConfirmClosure({ ...base, balanceOk: false, balance: 200 })).toBe(false);
  });
  it('retenue non validée : étape d\u2019abord', () => {
    const s = { ...base, settlementValidated: false };
    expect(nextOpenStep(s)).toBe('retenue');
    expect(canConfirmClosure(s)).toBe(false);
  });
  it('sans retenue ni caution : on peut confirmer directement', () => {
    const s = { ...base, hasSettlement: false, settlementValidated: false };
    expect(closureSteps(s).every((step) => !step.applies)).toBe(true);
    expect(canConfirmClosure(s)).toBe(true);
  });
  it('déjà clôturé, ou sans droit : pas de confirmation', () => {
    expect(canConfirmClosure({ ...base, closedAt: '2027-03-10T10:00:00Z' })).toBe(false);
    expect(canConfirmClosure({ ...base, canAct: false })).toBe(false);
  });
  it('lecture de la réponse du serveur, y compris montants masqués', () => {
    const s = parseClosureState({ rentalStatus: 'terminee', canAct: true, hasSettlement: true, settlementValidated: true, refundNeeded: true, toReturn: null, balanceOk: true });
    expect(s.toReturn).toBeNull();
    expect(s.refundNeeded).toBe(true);
    expect(parseClosureState(null).canAct).toBe(false);
  });
});
