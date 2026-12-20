import { closeBlockReason, damageCategory, DEFAULT_EQUIPMENT_KEYS, describeBasis, equipmentName, ESSENTIAL_EQUIPMENT_KEYS, fuelDelta, kmDelta, parseDamageLabel, returnSteps, canValidateRetenue, reasonIsComplete, ADJUST_REASONS, summarizeFindings } from '../flow';

declare const __dirname: string;
declare function require(name: string): any;
const nodeRequire = require;

const validated = { kind: 'validated' } as const;

describe('étapes du retour', () => {
  it('propriétaire : État, puis Retenue, puis Clôture', () => {
    const base = { role: 'owner' as const, rentalClosed: false, settlementDone: false };
    expect(returnSteps({ ...base, inspection: { kind: 'none' } }).steps.map((s) => s.status)).toEqual(['current', 'locked', 'locked']);
    expect(returnSteps({ ...base, inspection: validated }).currentKey).toBe('retenue');
    expect(returnSteps({ ...base, inspection: validated, settlementDone: true }).currentKey).toBe('cloture');
    expect(returnSteps({ ...base, inspection: validated, settlementDone: true, rentalClosed: true }).currentKey).toBeNull();
  });

  it('employé, réglage activé (par défaut) : il fait aussi la retenue, comme le propriétaire', () => {
    const steps = returnSteps({ role: 'employee', inspection: validated, rentalClosed: false, settlementDone: false });
    expect(steps.steps.map((s) => s.status)).toEqual(['done', 'current', 'locked']);
    expect(returnSteps({ role: 'employee', inspection: validated, rentalClosed: false, settlementDone: true }).currentKey).toBe('cloture');
  });

  it('employé, réglage désactivé : pas de retenue à faire, son constat est envoyé au propriétaire', () => {
    const steps = returnSteps({ role: 'employee', inspection: validated, rentalClosed: false, settlementDone: false, employeesCanValidate: false });
    expect(steps.steps.map((s) => s.status)).toEqual(['done', 'done', 'current']);
    expect(steps.currentKey).toBe('cloture');
  });

  it('une inspection passée avec raison, kilométrage et tableau de bord compte pour l\'état', () => {
    const skipped = { kind: 'skipped', hasReason: true, hasKm: true, hasFuel: true, hasDashboardPhoto: false } as const;
    expect(returnSteps({ role: 'owner', inspection: skipped, rentalClosed: false, settlementDone: false }).currentKey).toBe('retenue');
    expect(closeBlockReason({ inspection: skipped, mode: 'facultative' })).toBeNull();
    expect(closeBlockReason({ inspection: { kind: 'draft' }, mode: 'obligatoire' })).toBe('etat');
  });

  it('qui voit et valide la retenue : propriétaire et responsable toujours ; l\'employé seulement si l\'agence l\'autorise', () => {
    expect(canValidateRetenue('owner', false)).toBe(true);
    expect(canValidateRetenue('manager', false)).toBe(true);
    expect(canValidateRetenue('employee', true)).toBe(true);
    expect(canValidateRetenue('employee', false)).toBe(false);
    expect(canValidateRetenue(null, true)).toBe(false);
  });

  it('raison obligatoire pour modifier ou retirer : une des 5 raisons ; « autre » demande un texte', () => {
    expect(ADJUST_REASONS).toEqual(['geste_commercial', 'client_fidele', 'dommage_conteste', 'erreur_detection', 'autre']);
    expect(reasonIsComplete(null, 'texte')).toBe(false);
    expect(reasonIsComplete('client_fidele', '')).toBe(true);
    expect(reasonIsComplete('autre', '')).toBe(false);
    expect(reasonIsComplete('autre', 'ab')).toBe(false);
    expect(reasonIsComplete('autre', 'client très gentil')).toBe(true);
  });

});

describe('lecture de la base de calcul écrite par le serveur', () => {
  it('barème, carburant, retard, équipement, nettoyage, tabac', () => {
    expect(describeBasis('grid:rayure:grave')).toEqual({ key: 'retour.basis.grid', params: { category: 'rayure', severity: 'grave' } });
    expect(describeBasis('fuel:12.5:15.00')).toEqual({ key: 'retour.basis.fuel', params: { litres: 12.5, price: 15 } });
    expect(describeBasis('late:hourly:190:60:50.00:1:0:4:300.00')).toEqual({ key: 'retour.basis.late', params: { minutes: 190, tolerance: 60, rate: 50, capped: 1, days: 0, hours: 4, daily: 300 } });
    expect(describeBasis('late:hourly:3000:60:50.00:1:2:2:300.00')?.key).toBe('retour.basis.lateDays');
    expect(describeBasis('late:daily:1800:60:2:300.00')).toEqual({ key: 'retour.basis.lateDaily', params: { minutes: 1800, tolerance: 60, days: 2, daily: 300 } });
    expect(describeBasis('extend:1:300.00:0:90')).toEqual({ key: 'retour.basis.extend', params: { days: 1, daily: 300, minutes: 90 } });
    expect(describeBasis('extend:0.06:300.00:1:90')?.key).toBe('retour.basis.extendProrata');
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

describe('équipements', () => {
  it('nom : le texte du propriétaire, sinon la traduction, sinon la clé', () => {
    const t = (key: string) => (key === 'equipment.cric' ? 'Cric' : key);
    expect(equipmentName({ key: 'cric', label: null }, t)).toBe('Cric');
    expect(equipmentName({ key: 'perso_ab12cd34', label: 'Porte-vélo' }, t)).toBe('Porte-vélo');
    expect(equipmentName({ key: 'inconnu', label: null }, t)).toBe('inconnu');
  });
  it('les 8 essentiels sont des équipements par défaut ; la liste est la même que celle du serveur', () => {
    expect(ESSENTIAL_EQUIPMENT_KEYS).toHaveLength(8);
    for (const key of ESSENTIAL_EQUIPMENT_KEYS) expect(DEFAULT_EQUIPMENT_KEYS).toContain(key);
    expect(DEFAULT_EQUIPMENT_KEYS).toHaveLength(18);
  });
  it('la liste par défaut du serveur (migration 0098) est identique à celle de l\'application', () => {
    const fs = nodeRequire('node:fs');
    const path = nodeRequire('node:path');
    const sql: string = fs.readFileSync(path.resolve(__dirname, '../../../../supabase/migrations/0098_late_rules_and_equipment.sql'), 'utf8');
    const block = sql.slice(sql.indexOf('create or replace function public.default_equipment'), sql.indexOf('-- Crée la liste par défaut'));
    const rows = [...block.matchAll(/\('([a-z_]+)', '[a-z_]+', (\d+), (true|false), \d+\)/g)];
    expect(rows.map((m) => m[1])).toEqual([...DEFAULT_EQUIPMENT_KEYS]);
    expect(rows.filter((m) => m[3] === 'true').map((m) => m[1]).sort()).toEqual([...ESSENTIAL_EQUIPMENT_KEYS].sort());
    expect(Object.fromEntries(rows.map((m) => [m[1], Number(m[2])]))).toMatchObject({ triangle: 100, gilet: 50, extincteur: 250, trousse_secours: 120, roue_secours: 1200, cric: 300, cle_demonte_roue: 120, kit_anticrevaison: 200, cle_telecommande: 1200, carte_grise: 500, attestation_assurance: 200, tapis_sol: 250, cache_bagages: 500, enjoliveur: 150, siege_bebe: 1200, rehausseur: 350, gps: 1200, chargeur_cable: 80 });  });
});
