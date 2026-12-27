/** Historique des dommages d'une voiture : états (payé / réparé), filtres et tri. Logique pure, testée. */

export type DamageRow = {
  id: string;
  zone: string;
  type: string;
  gravite: string;
  source: string;
  attribution: 'location' | 'agence' | 'incertaine';
  statut: 'actif' | 'repare';
  /** Date de l'inspection où le dommage a été vu pour la première fois. */
  detectedAt: string | null;
  /** Type de cette inspection : départ, retour, référence… */
  detectedVia: string | null;
  rentalId: string | null;
  rentalNumber: string | null;
  customer: string | null;
  beforePhotoId: string | null;
  afterPhotoId: string | null;
  paidByRenter: boolean;
  paidAt: string | null;
  paidNote: string | null;
  repairedAt: string | null;
  repairNote: string | null;
};

export type DamageFilter = 'all' | 'todo' | 'repaired' | 'unpaid';
export const DAMAGES_PAGE_SIZE = 6;

/** « na » : pas de locataire à facturer (dommage déjà là avant la location, ou responsable non établi). */
export function paymentState(row: DamageRow): 'paid' | 'unpaid' | 'na' {
  if (row.attribution !== 'location') return 'na';
  return row.paidByRenter ? 'paid' : 'unpaid';
}

export const repairState = (row: DamageRow): 'repaired' | 'todo' => (row.statut === 'repare' ? 'repaired' : 'todo');

export function matchesFilter(row: DamageRow, filter: DamageFilter): boolean {
  switch (filter) {
    case 'todo':
      return repairState(row) === 'todo';
    case 'repaired':
      return repairState(row) === 'repaired';
    case 'unpaid':
      return paymentState(row) === 'unpaid';
    default:
      return true;
  }
}

export function damageCounts(rows: DamageRow[]): Record<DamageFilter, number> {
  return {
    all: rows.length,
    todo: rows.filter((r) => matchesFilter(r, 'todo')).length,
    repaired: rows.filter((r) => matchesFilter(r, 'repaired')).length,
    unpaid: rows.filter((r) => matchesFilter(r, 'unpaid')).length,
  };
}

/** Le plus récent d'abord ; sans date, à la fin. */
export function sortDamages(rows: DamageRow[]): DamageRow[] {
  return [...rows].sort((a, b) => (b.detectedAt ?? '').localeCompare(a.detectedAt ?? ''));
}

export function pageOf<T>(items: T[], page: number, size = DAMAGES_PAGE_SIZE): { items: T[]; pageCount: number; page: number } {
  const pageCount = Math.max(1, Math.ceil(items.length / size));
  const safe = Math.min(Math.max(1, page), pageCount);
  return { items: items.slice((safe - 1) * size, safe * size), pageCount, page: safe };
}

type Raw = Record<string, unknown>;
const text = (v: unknown): string | null => (typeof v === 'string' && v ? v : null);
const one = <T,>(v: unknown): T | null => (Array.isArray(v) ? ((v[0] as T) ?? null) : ((v as T | null) ?? null));

/** Ligne de la base (avec les jointures de la requête) → ligne de l'écran. Les colonnes « payé / réparé » peuvent manquer (migration pas encore installée). */
export function damageFromRow(raw: Raw): DamageRow {
  const inspection = one<Raw>(raw.first_seen);
  const rental = one<Raw>(raw.rental);
  const customer = one<Raw>(rental?.customer);
  const attribution = raw.attribution === 'location' || raw.attribution === 'agence' ? raw.attribution : 'incertaine';
  return {
    id: String(raw.id),
    zone: String(raw.zone ?? ''),
    type: String(raw.type ?? ''),
    gravite: String(raw.gravite ?? 'leger'),
    source: String(raw.source ?? 'inspection'),
    attribution,
    statut: raw.statut === 'repare' ? 'repare' : 'actif',
    detectedAt: text(inspection?.date_inspection) ?? text(raw.created_at),
    detectedVia: text(inspection?.type),
    rentalId: text(raw.attributed_rental_id),
    rentalNumber: text(rental?.numero),
    customer: text(customer?.nom_complet),
    beforePhotoId: text(raw.before_photo_id),
    afterPhotoId: text(raw.after_photo_id),
    paidByRenter: raw.paid_by_renter === true,
    paidAt: text(raw.paid_at),
    paidNote: text(raw.paid_note),
    repairedAt: text(raw.repaired_at),
    repairNote: text(raw.repair_note),
  };
}
