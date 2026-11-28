import { closeBlockReason, damageCategory, describeBasis, fuelDelta, kmDelta, parseDamageLabel, returnSteps, showsAmounts, summarizeFindings } from '../flow';

const validated = { kind: 'validated' } as const;

describe('étapes du retour', () => {
  it('propriétaire : État, puis Retenue, puis Clôture', () => {
    const base = { role: 'owner' as const, rentalClosed: false, settlementDone: false };
    expect(returnSteps({ ...base, inspection: { kind: 'none' } }).steps.map((s) => s.status)).toEqual(['current', 'locked', 'locked']);
    expect(returnSteps({ ...base, inspection: validated }).currentKey).toBe('retenue');
    expect(returnSteps({ ...base, inspection: validated, settlementDone: true }).currentKey).toBe('cloture');
    expect(returnSteps({ ...base, inspection: validated, settlementDone: true, rentalClosed: true }).currentKey).toBeNull();
  });

  it('employé : pas de retenue à faire, son constat est envoyé au responsable', () => {
    const steps = returnSteps({ role: 'employee', inspection: validated, rentalClosed: false, settlementDone: false });
    expect(steps.steps.map((s) => s.status)).toEqual(['done', 'done', 'current']);
    expect(steps.currentKey).toBe('cloture');
  });

  it('une inspection passée avec raison, kilométrage et tableau de bord compte pour l\'état', () => {
    const skipped = { kind: 'skipped', hasReason: true, hasKm: true, hasDashboardPhoto: true } as const;
    expect(returnSteps({ role: 'owner', inspection: skipped, rentalClosed: false, settlementDone: false }).currentKey).toBe('retenue');
    expect(closeBlockReason({ inspection: skipped, mode: 'facultative' })).toBeNull();
    expect(closeBlockReason({ inspection: { kind: 'draft' }, mode: 'obligatoire' })).toBe('etat');
  });

  it('seuls le propriétaire et le responsable voient des montants', () => {
    expect(showsAmounts('owner')).toBe(true);
    expect(showsAmounts('manager')).toBe(true);
    expect(showsAmounts('employee')).toBe(false);
    expect(showsAmounts(null)).toBe(false);
  });
});

describe('lecture de la base de calcul écrite par le serveur', () => {
  it('barème, carburant, retard, équipement, nettoyage, tabac', () => {
    expect(describeBasis('grid:rayure:grave')).toEqual({ key: 'retour.basis.grid', params: { category: 'rayure', severity: 'grave' } });
    expect(describeBasis('fuel:12.5:15.00')).toEqual({ key: 'retour.basis.fuel', params: { litres: 12.5, price: 15 } });
    expect(describeBasis('late:180:60:50')).toEqual({ key: 'retour.basis.late', params: { minutes: 180, tolerance: 60, rate: 50 } });
    expect(describeBasis('equipment:cric')).toEqual({ key: 'retour.basis.equipment', params: { equipment: 'cric' } });
    expect(describeBasis('clean:tres_sale')).toEqual({ key: 'retour.basis.clean', params: { level: 'tres_sale' } });
    expect(describeBasis('tobacco')).toEqual({ key: 'retour.basis.tobacco', params: {} });
    expect(describeBasis(null)).toBeNull();
    expect(describeBasis('inconnu:x')).toBeNull();
  });
  it('libellé d\'une ligne de dommage', () => {
    expect(parseDamageLabel('portiere_arriere_droit:rayure:grave')).toEqual({ zone: 'portiere_arriere_droit', type: 'rayure', gravite: 'grave' });
    expect(parseDamageLabel('cric')).toBeNull();
  });
  it('catégories de barème : mêmes résultats que la fonction SQL', () => {
    expect(damageCategory('portiere_arriere_droit', 'rayure')).toBe('rayure');
    expect(damageCategory('capot', 'bosse')).toBe('bosse');
    expect(damageCategory('jante_avant_gauche', 'rayure')).toBe('jante');
    expect(damageCategory('toit', 'jante_frottee')).toBe('jante');
    expect(damageCategory('pare_brise', 'fissure')).toBe('pare_brise');
    expect(damageCategory('lunette_arriere', 'eclat')).toBe('pare_brise');
    expect(damageCategory('retroviseur_droit', 'bosse')).toBe('retroviseur');
    expect(damageCategory('tableau_de_bord', 'tache')).toBe('interieur');
    expect(damageCategory('pare_choc_avant', 'tache')).toBe('rayure');
  });
});

describe('comparaison départ / retour', () => {
  it('carburant et kilométrage', () => {
    expect(fuelDelta(6, 4)).toBe(-2);
    expect(fuelDelta(4, 4)).toBe(0);
    expect(fuelDelta(null, 4)).toBeNull();
    expect(kmDelta(48230, 49470)).toBe(1240);
    expect(kmDelta(49470, 48230)).toBeNull();
    expect(kmDelta(null, 100)).toBeNull();
  });
  it('puces de résumé : nouveaux, déjà connus, à vérifier (les écartés ne comptent pas)', () => {
    expect(summarizeFindings([
      { matchesDamageId: null, toVerify: false, decision: 'propose' },
      { matchesDamageId: 'a', toVerify: false, decision: 'propose' },
      { matchesDamageId: 'b', toVerify: false, decision: 'propose' },
      { matchesDamageId: null, toVerify: true, decision: 'propose' },
      { matchesDamageId: null, toVerify: true, decision: 'ecarte' },
    ])).toEqual({ fresh: 2, known: 2, toVerify: 1 });
  });
});
