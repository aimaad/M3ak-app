// Barème des dommages par groupe de zones, coefficient par catégorie de voiture, référence BIBIP. Logique pure (testée sans réseau).
// Règle de prix : barème × coefficient de la catégorie, arrondi à 50 MAD. Le serveur fait le même calcul (round50) ; l'app l'AFFICHE seulement.

export const ZONE_GROUPS = ['portiere', 'pare_chocs', 'capot', 'jante', 'retroviseur', 'pare_brise', 'siege'] as const;
export type ZoneGroup = (typeof ZONE_GROUPS)[number];
export type Family = 'rayure' | 'bosse' | 'jante' | 'pare_brise' | 'retroviseur' | 'interieur';
export type Severity = 'leger' | 'modere' | 'grave';
export const SEVERITY_LIST: Severity[] = ['leger', 'modere', 'grave'];
export const CAR_CATEGORIES = ['economique', 'compacte', 'berline', 'suv', 'utilitaire', 'minibus', 'luxe'] as const;
export type CarCategory = (typeof CAR_CATEGORIES)[number];

/** Les 10 lignes du barème (zone + famille), dans l'ordre d'affichage. */
export const TARIFF_CELLS: { zone: ZoneGroup; family: Family }[] = [
  { zone: 'portiere', family: 'rayure' }, { zone: 'portiere', family: 'bosse' },
  { zone: 'pare_chocs', family: 'rayure' }, { zone: 'pare_chocs', family: 'bosse' },
  { zone: 'capot', family: 'rayure' }, { zone: 'capot', family: 'bosse' },
  { zone: 'jante', family: 'jante' }, { zone: 'retroviseur', family: 'retroviseur' }, { zone: 'pare_brise', family: 'pare_brise' }, { zone: 'siege', family: 'interieur' },
];

export const DEFAULT_COEFFICIENTS: Record<CarCategory, number> = { economique: 1, compacte: 1, berline: 1.2, suv: 1.3, utilitaire: 1.2, minibus: 1.3, luxe: 2 };

/** Arrondi au multiple de 50 MAD le plus proche (identique à `round50` côté serveur). */
export const roundTo50 = (value: number): number => Math.round(value / 50) * 50;

/** Prix retenu : barème × coefficient, arrondi à 50. */
export const damagePrice = (base: number, coefficient: number): number => roundTo50(base * coefficient);

export type TariffRow = { zone: ZoneGroup; family: Family; severity: Severity; amount: number };
export const cellKey = (zone: string, family: string, severity: string): string => `${zone}:${family}:${severity}`;
export const indexTariff = <T extends { zone: string; family: string; severity: string }>(rows: T[]): Record<string, T> => Object.fromEntries(rows.map((r) => [cellKey(r.zone, r.family, r.severity), r]));

export type ReferenceCell = {
  zone: ZoneGroup; family: Family; severity: Severity; low: number; median: number; high: number;
  source: 'devis_garages' | 'reparations_reelles' | 'recherche_web'; confidence: 'haute' | 'moyenne' | 'basse'; samples: number; collectedOn: string; repair: string; scope: 'ville' | 'national'; stale: boolean; category: string;
};

/** Écart (en %) entre le barème de l'agence et une référence : positif = le barème est AU-DESSUS. Null si la référence est nulle. */
export function gapPercent(tariff: number, reference: number): number | null {
  return reference > 0 ? Math.round(((tariff - reference) / reference) * 100) : null;
}

/** « Mois année » d'une date ISO, pour « devis de 4 garages, Casablanca, nov. 2026 ». */
export function monthLabel(iso: string, language: string): string {
  const d = new Date(`${iso.slice(0, 10)}T12:00:00Z`);
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleDateString(language === 'ar' ? 'ar-MA' : 'fr-FR', { month: 'short', year: 'numeric', timeZone: 'UTC' });
}

export type DepartureTariff = { category: string | null; coefficient: number; sha256: string; locked: boolean; /** false : montants masqués par le serveur (ni droit de voir les montants, ni droit de valider la retenue). */ visible?: boolean; rows: { zone: ZoneGroup; family: Family; severity: Severity; base: number; amount: number }[] };

/** Valeur stockée dans le contrat (clé `tarif_dommages_depart`) : JSON compact, relu à l'identique pour l'annexe. */
export function serializeDepartureTariff(tariff: DepartureTariff): string {
  return JSON.stringify({ c: tariff.category, k: tariff.coefficient, h: tariff.sha256.slice(0, 12), r: tariff.rows.map((r) => [r.zone, r.family, r.severity, r.amount]) });
}
export function parseDepartureTariff(value: string | undefined | null): { category: string | null; coefficient: number; hash: string; rows: { zone: string; family: string; severity: string; amount: number }[] } | null {
  if (!value) return null;
  try {
    const j = JSON.parse(value) as { c: string | null; k: number; h: string; r: [string, string, string, number][] };
    if (!Array.isArray(j.r)) return null;
    return { category: j.c ?? null, coefficient: Number(j.k) || 1, hash: String(j.h ?? ''), rows: j.r.map(([zone, family, severity, amount]) => ({ zone, family, severity, amount: Number(amount) })) };
  } catch { return null; }
}
