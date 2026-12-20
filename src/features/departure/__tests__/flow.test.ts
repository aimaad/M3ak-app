import { DEFAULT_DEPARTURE_POLICY, type DepartureCheck } from '@/features/rentals/departure-check';

import {
  amountToCollect, canSkipInspection, defaultPayChoice, departSteps, employeeCollectAmount, documentsDone, etatDone, isFirstInspection, keysBlockReason, moneyVisibility, skipReasonValid,
  type InspectionState,
} from '../flow';

const check = (over: Partial<DepartureCheck> = {}, confirmed = true): DepartureCheck => ({
  rentalId: 'r1', policy: DEFAULT_DEPARTURE_POLICY, parties: [], blockingCount: 0, warningCount: 0, override: null,
  confirmation: { confirmed, stale: false, confirmedByName: 'Ahmed', confirmedAt: '2026-12-01T09:00:00Z' },
  enforced: true, ok: true, canDepart: true, ...over,
});
const validated: InspectionState = { kind: 'validated' };
const skippedOk: InspectionState = { kind: 'skipped', hasReason: true, hasKm: true, hasFuel: true, hasDashboardPhoto: false };

describe('étapes du départ', () => {
  it('documents : fait quand le serveur autorise et que la vérification est confirmée', () => {
    expect(documentsDone(check())).toBe(true);
    expect(documentsDone(check({}, false))).toBe(false);
    expect(documentsDone(check({ canDepart: false, ok: false, blockingCount: 1 }))).toBe(false);
    expect(documentsDone(null)).toBe(false);
  });

  it('documents : politique non bloquante avec anomalies, la confirmation est impossible mais le départ reste permis', () => {
    expect(documentsDone(check({ enforced: false, canDepart: true, blockingCount: 1, ok: false }, false))).toBe(true);
    expect(documentsDone(check({ enforced: true, canDepart: false, blockingCount: 1, ok: false }, false))).toBe(false);
  });

  it('état : validé ou signé, ou passé avec raison + kilométrage + photo du tableau de bord', () => {
    expect(etatDone(validated)).toBe(true);
    expect(etatDone({ kind: 'signed' })).toBe(true);
    expect(etatDone(skippedOk)).toBe(true);
    expect(etatDone({ kind: 'skipped', hasReason: true, hasKm: true, hasFuel: false, hasDashboardPhoto: false })).toBe(false);
    expect(etatDone({ kind: 'skipped', hasReason: true, hasKm: true, hasFuel: true, hasDashboardPhoto: false })).toBe(true);
    expect(etatDone({ kind: 'skipped', hasReason: true, hasKm: true, hasFuel: false, hasDashboardPhoto: true })).toBe(true);
    expect(etatDone({ kind: 'skipped', hasReason: true, hasKm: false, hasFuel: true, hasDashboardPhoto: true })).toBe(false);
    expect(etatDone({ kind: 'skipped', hasReason: false, hasKm: true, hasFuel: true, hasDashboardPhoto: true })).toBe(false);
    expect(etatDone({ kind: 'draft' })).toBe(false);
    expect(etatDone({ kind: 'none' })).toBe(false);
  });

  it('ordre imposé : une seule étape en cours, les suivantes verrouillées', () => {
    const start = departSteps({ check: check({}, false), inspection: { kind: 'none' }, contractSigned: false, inspectionSigned: false });
    expect(start.steps.map((s) => s.status)).toEqual(['current', 'locked', 'locked']);
    const mid = departSteps({ check: check(), inspection: { kind: 'none' }, contractSigned: false, inspectionSigned: false });
    expect(mid.steps.map((s) => s.status)).toEqual(['done', 'current', 'locked']);
    expect(mid.currentKey).toBe('etat');
    const end = departSteps({ check: check(), inspection: validated, contractSigned: false, inspectionSigned: false });
    expect(end.currentKey).toBe('signature');
  });

  it('signature : le client signe le contrat ET la carte des dommages ; une inspection passée n\'a pas de carte à signer', () => {
    expect(departSteps({ check: check(), inspection: validated, contractSigned: true, inspectionSigned: false }).currentKey).toBe('signature');
    expect(departSteps({ check: check(), inspection: validated, contractSigned: true, inspectionSigned: true }).currentKey).toBeNull();
    expect(departSteps({ check: check(), inspection: skippedOk, contractSigned: true, inspectionSigned: false }).currentKey).toBeNull();
  });
});

describe('« Remettre les clés »', () => {
  const ready = { check: check(), inspection: validated, contractSigned: true, inspectionSigned: true, collectNow: 0, collectedNow: false };

  it('est possible quand tout est fait', () => {
    expect(keysBlockReason(ready)).toBeNull();
  });

  it('donne toujours la raison, dans l\'ordre : documents, état, signature, paiement', () => {
    expect(keysBlockReason({ ...ready, check: check({}, false) })).toBe('documents');
    expect(keysBlockReason({ ...ready, inspection: { kind: 'draft' } })).toBe('etat');
    expect(keysBlockReason({ ...ready, contractSigned: false })).toBe('signature');
    expect(keysBlockReason({ ...ready, inspectionSigned: false })).toBe('signature');
    expect(keysBlockReason({ ...ready, collectNow: 1500, collectedNow: false })).toBe('payment');
    expect(keysBlockReason({ ...ready, collectNow: 1500, collectedNow: true })).toBeNull();
  });
});

describe('ce que voit chaque rôle', () => {
  it('le propriétaire et le responsable voient tout', () => {
    for (const role of ['owner', 'manager'] as const) {
      expect(moneyVisibility(role, false)).toEqual({ figures: true, collectNow: true, depositAmount: true, depositSwitch: true, paymentsAndDeposit: true });
    }
  });

  it('l\'employé ne voit jamais le total, la remise, les frais, ni les paiements et la caution détaillés', () => {
    for (const can of [true, false]) {
      const v = moneyVisibility('employee', can);
      expect(v.figures).toBe(false);
      expect(v.paymentsAndDeposit).toBe(false);
    }
  });

  it('employé autorisé à encaisser : « À encaisser maintenant » et le montant de la caution seulement', () => {
    expect(moneyVisibility('employee', true)).toEqual({ figures: false, collectNow: true, depositAmount: true, depositSwitch: true, paymentsAndDeposit: false });
  });

  it('employé non autorisé : seulement l\'interrupteur « Caution reçue », sans montant', () => {
    expect(moneyVisibility('employee', false)).toEqual({ figures: false, collectNow: false, depositAmount: false, depositSwitch: true, paymentsAndDeposit: false });
  });
});

describe('encaissement', () => {
  const rental = { prixTotal: 5000, acomptePrevu: 1500, acomptePaye: 0 };
  it('Tout / Acompte / Plus tard', () => {
    expect(amountToCollect('tout', rental)).toBe(5000);
    expect(amountToCollect('acompte', rental)).toBe(1500);
    expect(amountToCollect('plus_tard', rental)).toBe(0);
  });
  it('déduit ce qui est déjà encaissé, jamais négatif', () => {
    expect(amountToCollect('tout', { ...rental, acomptePaye: 1500 })).toBe(3500);
    expect(amountToCollect('acompte', { ...rental, acomptePaye: 1500 })).toBe(0);
    expect(amountToCollect('tout', { ...rental, acomptePaye: 9000 })).toBe(0);
    expect(amountToCollect('tout', { prixTotal: null, acomptePrevu: 0, acomptePaye: 0 })).toBe(0);
  });
});

describe('passer l\'inspection', () => {
  it('seulement si l\'agence l\'a laissée facultative ; un employé doit y être autorisé', () => {
    expect(canSkipInspection('obligatoire', true, 'owner')).toBe(false);
    expect(canSkipInspection('facultative', true, 'employee')).toBe(true);
    expect(canSkipInspection('facultative', false, 'employee')).toBe(false);
    expect(canSkipInspection('facultative', false, 'manager')).toBe(true);
  });
  it('la raison est obligatoire ; « Autre » exige un texte', () => {
    expect(skipReasonValid(null, '')).toBe(false);
    expect(skipReasonValid('client_presse', '')).toBe(true);
    expect(skipReasonValid('autre', 'ab')).toBe(false);
    expect(skipReasonValid('autre', 'véhicule au garage')).toBe(true);
  });
  it('première inspection d\'une voiture = mode référence', () => {
    expect(isFirstInspection(0, 0)).toBe(true);
    expect(isFirstInspection(1, 0)).toBe(false);
    expect(isFirstInspection(0, 2)).toBe(false);
  });
});

describe('« À encaisser maintenant » de l\'employé : un seul montant selon la règle de l\'agence', () => {
  const rental = { prixTotal: 5000, acomptePrevu: 1500, acomptePaye: 0 };
  it('règle « acompte » : l\'acompte prévu non encore encaissé', () => {
    expect(employeeCollectAmount('acompte', rental)).toBe(1500);
    expect(employeeCollectAmount('acompte', { ...rental, acomptePaye: 1500 })).toBe(0);
    expect(employeeCollectAmount('acompte', { ...rental, acomptePrevu: 0 })).toBe(0);
  });
  it('règle « total » : la totalité du solde', () => {
    expect(employeeCollectAmount('total', rental)).toBe(5000);
    expect(employeeCollectAmount('total', { ...rental, acomptePaye: 1500 })).toBe(3500);
  });
  it('le propriétaire reçoit d\'office le choix correspondant à la règle', () => {
    expect(defaultPayChoice('total')).toBe('tout');
    expect(defaultPayChoice('acompte')).toBe('acompte');
  });
});
