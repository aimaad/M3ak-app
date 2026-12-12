// Parcours du retour : État → Retenue → Clôture. Logique PURE : étapes, ce que chaque rôle voit, lecture des lignes de retenue
// calculées par le serveur (base de calcul), comparaison départ/retour. Aucun montant n'est jamais calculé ici : le serveur fait foi.
import { isManagerRole, type InspectionState, type Role } from '@/features/departure/flow';
import { etatDone } from '@/features/departure/flow';

export type ReturnStepKey = 'etat' | 'retenue' | 'cloture';
export type StepStatus = 'done' | 'current' | 'locked';

export type ReturnInput = {
  role: Role | null;
  inspection: InspectionState;
  /** Mode « facultative » au retour : l'inspection peut être passée (avec raison). */
  rentalClosed: boolean;
  /** Retenue validée (ou rien à retenir : pas de caution). */
  settlementDone: boolean;
  /** Réglage de l'agence « Les employés peuvent valider la retenue » (activé par défaut). */
  employeesCanValidate?: boolean;
};

export function returnSteps(input: ReturnInput): { steps: { key: ReturnStepKey; status: StepStatus }[]; currentKey: ReturnStepKey | null } {
  const manager = canValidateRetenue(input.role, input.employeesCanValidate ?? true);
  const drafts: { key: ReturnStepKey; done: boolean }[] = [
    { key: 'etat', done: etatDone(input.inspection) || input.rentalClosed },
    // Si le réglage de l'agence l'interdit, l'employé n'a pas d'étape « Retenue » : son constat est envoyé au propriétaire, qui valide.
    { key: 'retenue', done: !manager || input.settlementDone || input.rentalClosed },
    { key: 'cloture', done: input.rentalClosed },
  ];
  let currentKey: ReturnStepKey | null = null;
  const steps = drafts.map((d) => {
    if (d.done) return { key: d.key, status: 'done' as const };
    if (currentKey !== null) return { key: d.key, status: 'locked' as const };
    currentKey = d.key;
    return { key: d.key, status: 'current' as const };
  });
  return { steps, currentKey };
}

/** Pourquoi « Clôturer le retour » est grisé (null = possible). Le serveur applique la même règle. */
export function closeBlockReason(input: { inspection: InspectionState; mode: 'obligatoire' | 'facultative' }): 'etat' | null {
  if (etatDone(input.inspection)) return null;
  // Retour « facultatif » : l'app demande une inspection OU une raison tracée pour la passer.
  return 'etat';
}

/**
 * Qui voit et valide la retenue au retour : le propriétaire et le responsable ; l'employé aussi quand l'agence l'autorise (activé par défaut).
 * Sinon il ne voit AUCUN montant : seulement le constat envoyé au propriétaire. (Le serveur applique la même règle.)
 */
export const canValidateRetenue = (role: Role | null | undefined, employeesCanValidate: boolean): boolean => isManagerRole(role) || (role === 'employee' && employeesCanValidate);

/** Raisons proposées pour modifier ou retirer une ligne (la liste est aussi contrôlée par le serveur). */
export const ADJUST_REASONS = ['geste_commercial', 'client_fidele', 'dommage_conteste', 'erreur_detection', 'autre'] as const;
export type AdjustReason = (typeof ADJUST_REASONS)[number];
/** Texte libre obligatoire seulement pour « autre » (3 caractères au moins). */
export const reasonIsComplete = (code: AdjustReason | null, text: string): boolean => code !== null && (code !== 'autre' || text.trim().length >= 3);

export type SettlementLineKind = 'dommage' | 'carburant' | 'kilometres' | 'retard' | 'prolongation' | 'equipement' | 'nettoyage' | 'tabac';
export type Basis = { key: string; params: Record<string, string | number> };

/** Lit la base de calcul écrite par le serveur (« grid:rayure:grave », « fuel:12.5:15.00 »…) pour l'afficher traduite. */
export function describeBasis(basis: string | null | undefined): Basis | null {
  if (!basis) return null;
  const parts = basis.split(':');
  const [kind, a, b, c] = parts;
  switch (kind) {
    case 'grid': return { key: 'retour.basis.grid', params: { category: a, severity: b } };
    case 'fuel': return { key: 'retour.basis.fuel', params: { litres: Number(a), price: Number(b) } };
    // Retard à l'heure : « late:hourly:minutes:tolérance:tarif:plafond(0/1):jours:heures:prix_du_jour »
    case 'late': {
      // Retard par jour : « late:daily:minutes:tolérance:jours:prix_du_jour »
      if (a === 'daily') return { key: 'retour.basis.lateDaily', params: { minutes: Number(b), tolerance: Number(c), days: Number(parts[4]), daily: Number(parts[5]) } };
      if (a !== 'hourly') return null;
      const days = Number(parts[6]);
      return { key: days > 0 ? 'retour.basis.lateDays' : 'retour.basis.late', params: { minutes: Number(b), tolerance: Number(c), rate: Number(parts[4]), capped: Number(parts[5]), days, hours: Number(parts[7]), daily: Number(parts[8]) } };
    }
    // Prolongation : « extend:jours:prix_du_jour:prorata(0/1):minutes »
    case 'extend': return { key: parts[3] === '1' ? 'retour.basis.extendProrata' : 'retour.basis.extend', params: { days: Number(a), daily: Number(b), minutes: Number(parts[4]) } };
    // Barème par zone : « tariff:groupe:famille:gravité:barème:coefficient:origine » (origine : signed = barème signé au départ, agency = barème actuel)
    case 'tariff': {
      const base = Number(parts[4]); const coef = Number(parts[5]);
      return { key: parts[6] === 'signed' ? 'retour.basis.tariffSigned' : 'retour.basis.tariffAgency', params: { group: a, family: b, severity: c, base, coef, amount: Math.round((base * coef) / 50) * 50 } };
    }
    case 'equipment': return { key: 'retour.basis.equipment', params: { equipment: a } };
    case 'clean': return { key: 'retour.basis.clean', params: { level: a } };
    case 'tobacco': return { key: 'retour.basis.tobacco', params: {} };
    default: return null;
  }
}

/** Pour une ligne de dommage, le serveur écrit « zone:type:gravité » dans le libellé. */
export function parseDamageLabel(label: string): { zone: string; type: string; gravite: string } | null {
  const [zone, type, gravite] = label.split(':');
  return zone && type && gravite ? { zone, type, gravite } : null;
}

/** Catégorie de barème d'un dommage : copie EXACTE de la fonction SQL `damage_category` (un test compare les deux). */
export function damageCategory(zone: string, type: string): 'rayure' | 'bosse' | 'jante' | 'pare_brise' | 'retroviseur' | 'interieur' {
  if (zone.startsWith('jante_') || type === 'jante_frottee') return 'jante';
  if (['pare_brise', 'lunette_arriere', 'vitre'].includes(zone)) return 'pare_brise';
  if (zone.startsWith('retroviseur_')) return 'retroviseur';
  if (['tableau_de_bord', 'siege_avant', 'siege_arriere', 'coffre_interieur', 'interieur'].includes(zone)) return 'interieur';
  return type === 'bosse' ? 'bosse' : 'rayure';
}

/** Écart de carburant entre départ et retour, en huitièmes (négatif = en moins), ou null s'il manque un relevé. */
export const fuelDelta = (departEighths: number | null | undefined, retourEighths: number | null | undefined): number | null =>
  departEighths == null || retourEighths == null ? null : retourEighths - departEighths;

/** Écart de kilométrage (départ → retour), ou null si un relevé manque ou est incohérent. */
export const kmDelta = (depart: number | null | undefined, retour: number | null | undefined): number | null =>
  depart == null || retour == null || retour < depart ? null : retour - depart;

export type CompareFinding = { matchesDamageId: string | null; toVerify: boolean; decision: 'propose' | 'confirme' | 'ecarte' };
/** Puces de résumé : « 1 nouveau dommage », « 2 déjà connus », « 1 à vérifier ». */
export function summarizeFindings(findings: CompareFinding[]): { fresh: number; known: number; toVerify: number } {
  const active = findings.filter((f) => f.decision !== 'ecarte');
  return {
    fresh: active.filter((f) => f.matchesDamageId === null).length,
    known: active.filter((f) => f.matchesDamageId !== null).length,
    toVerify: active.filter((f) => f.toVerify && f.decision === 'propose').length,
  };
}

export const SEVERITIES = ['leger', 'modere', 'grave'] as const;

/**
 * Une location démarrée AVANT la mise à jour (inspection de départ ancienne, ou aucune) garde l'ancien parcours de retour :
 * l'ancienne inspection, l'analyse existante et la retenue manuelle sur la caution. Le nouveau parcours (comparaison, retenue calculée)
 * suppose une inspection de départ de la nouvelle version, seule capable de prouver l'état au départ.
 */
export const usesNewReturnFlow = (departInspection: { version: number } | null | undefined): boolean => departInspection?.version === 2;

/** Nom affiché d'un équipement : le texte du propriétaire pour un équipement ajouté, sinon le nom traduit de l'équipement par défaut. */
export function equipmentName(item: { key: string; label: string | null }, t: (key: string) => string): string {
  if (item.label) return item.label;
  const translated = t(`equipment.${item.key}`);
  return translated === `equipment.${item.key}` ? item.key : translated;
}

/** Les équipements par défaut (clés) : le serveur a la même liste (`default_equipment`). */
export const DEFAULT_EQUIPMENT_KEYS = [
  'triangle', 'gilet', 'extincteur', 'trousse_secours', 'roue_secours', 'cric', 'cle_demonte_roue', 'kit_anticrevaison', 'cle_telecommande', 'carte_grise',
  'attestation_assurance', 'tapis_sol', 'cache_bagages', 'enjoliveur', 'siege_bebe', 'rehausseur', 'gps', 'chargeur_cable',
] as const;
export const ESSENTIAL_EQUIPMENT_KEYS = ['triangle', 'gilet', 'extincteur', 'roue_secours', 'cric', 'cle_demonte_roue', 'cle_telecommande', 'carte_grise'] as const;
