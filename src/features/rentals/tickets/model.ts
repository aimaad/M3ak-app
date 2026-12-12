/** Logique pure de la liste des locations en billets : filtres, couleurs, compte à rebours, pagination. Aucun montant n'est calculé ici. */

export type TicketFilter = 'toutes' | 'actives' | 'retard' | 'route' | 'aujourdhui' | 'cloturer' | 'venir' | 'termine' | 'annulee';
/** Filtres supplémentaires venus de l'accueil (avec une période choisie sur le téléphone). */
export type FocusFilter = 'periode_actives' | 'periode_departs' | 'periode_retours' | 'avenir' | 'attente';
/** « traiter » : pile À TRAITER (en retard puis à clôturer). */
export type ListFilter = TicketFilter | FocusFilter | 'traiter';
export const PAGE_SIZE = 10;

export type RentalDisplayStatus = 'a_venir' | 'sur_la_route' | 'retour_aujourdhui' | 'en_retard' | 'a_cloturer' | 'terminee' | 'annulee';

/** Une ligne renvoyée par `list_rentals_page` (montants déjà masqués par le serveur). */
export type TicketRow = {
  id: string;
  numero: string;
  displayStatus: RentalDisplayStatus;
  customerName: string | null;
  customerPhone: string | null;
  vehicleId: string | null;
  /** Chemin de la photo principale dans Ma Flotte (null : image par défaut). */
  photoPath: string | null;
  vehicleLabel: string;
  plate: string;
  start: string;
  end: string;
  departedAt: string | null;
  returnedAt: string | null;
  days: number;
  contractStatus: string | null;
  depositStatus: string | null;
  caution: number | null;
  retained: number | null;
  amountsVisible: boolean;
  /** « paye » ou autre : statut de paiement (pas un montant). */
  paymentStatus: string | null;
  balanceDue: number | null;
  advance: number | null;
  /** À clôturer : ce qui bloque (retenue à valider, caution à rendre, paiement à encaisser). */
  closureReason: 'retenue' | 'caution' | 'paiement' | null;
  retentionProposed: number | null;
  /** Annulée : date, motif (annulation du départ) et PRÉNOM de qui a annulé, donnés par le serveur. */
  cancelledAt: string | null;
  cancelReason: string | null;
  cancelledBy: string | null;
};

export type TicketCounts = Record<TicketFilter, number>;
export const EMPTY_COUNTS: TicketCounts = { toutes: 0, actives: 0, retard: 0, route: 0, aujourdhui: 0, cloturer: 0, venir: 0, termine: 0, annulee: 0 };

/** Ordre des pastilles de filtre (le serveur donne les chiffres). */
export const CHIP_ORDER: TicketFilter[] = ['toutes', 'actives', 'retard', 'route', 'cloturer', 'venir', 'termine', 'annulee'];

export type TicketKind = 'late' | 'today' | 'run' | 'close' | 'next' | 'done' | 'cancelled';

export function kindOf(status: RentalDisplayStatus): TicketKind {
  switch (status) {
    case 'en_retard': return 'late';
    case 'retour_aujourdhui': return 'today';
    case 'sur_la_route': return 'run';
    case 'a_cloturer': return 'close';
    case 'a_venir': return 'next';
    case 'terminee': return 'done';
    case 'annulee': return 'cancelled';
  }
}

export type TicketLook = { accent: string; label: string; edge: string; stub: string; bar: string; ctaBg: string; ctaFg: string; clock: string };

/** Couleurs de la maquette, par statut (jamais de couleur seule : chaque billet porte aussi son libellé). */
export const LOOKS: Record<TicketKind, TicketLook> = {
  late: { accent: '#C42B4B', label: '#A3213D', edge: '#F0A5B4', stub: '#FFF5F7', bar: '#C42B4B', ctaBg: '#C42B4B', ctaFg: '#FFFFFF', clock: '#A3213D' },
  today: { accent: '#CA531D', label: '#B5481A', edge: '#F6C9B3', stub: '#FFF8F4', bar: '#CA531D', ctaBg: '#CA531D', ctaFg: '#FFFFFF', clock: '#202527' },
  run: { accent: '#3B74C4', label: '#2D5FA6', edge: '#E2E4E5', stub: '#FFFFFF', bar: '#3B74C4', ctaBg: '#202527', ctaFg: '#FFFFFF', clock: '#202527' },
  close: { accent: '#E0B000', label: '#7A5A00', edge: '#F0DC9A', stub: '#FFFCF0', bar: '#E0B000', ctaBg: '#202527', ctaFg: '#FFFFFF', clock: '#202527' },
  next: { accent: '#7C8487', label: '#4A5153', edge: '#E2E4E5', stub: '#FFFFFF', bar: '#9AA4A8', ctaBg: '#202527', ctaFg: '#FFFFFF', clock: '#202527' },
  done: { accent: '#1A7F53', label: '#1A7F53', edge: '#E2E4E5', stub: '#FFFFFF', bar: '#1A7F53', ctaBg: '#F1F2F2', ctaFg: '#202527', clock: '#202527' },
  cancelled: { accent: '#7C8487', label: '#4A5153', edge: '#E2E4E5', stub: '#FFFFFF', bar: '#C9CDCF', ctaBg: '#F1F2F2', ctaFg: '#202527', clock: '#5E6466' },
};

export type TicketClock =
  | { mode: 'down'; seconds: number }
  | { mode: 'up'; seconds: number }
  | { mode: 'text'; key: 'toValidate' | 'noRetention' | 'retention' | 'closedFile' | 'cancelled' };

/** Compteur du billet : à rebours jusqu'au retour (ou au départ), « depuis » pour un retard, sinon un texte. */
export function clockOf(row: TicketRow, nowMs: number): TicketClock {
  const end = Date.parse(row.end);
  const start = Date.parse(row.start);
  switch (kindOf(row.displayStatus)) {
    case 'late': return { mode: 'up', seconds: Math.max(0, Math.floor((nowMs - end) / 1000)) };
    case 'today':
    case 'run': return { mode: 'down', seconds: Math.max(0, Math.floor((end - nowMs) / 1000)) };
    case 'next': return { mode: 'down', seconds: Math.max(0, Math.floor((start - nowMs) / 1000)) };
    case 'close': return { mode: 'text', key: 'toValidate' };
    case 'cancelled': return { mode: 'text', key: 'cancelled' };
    case 'done':
      if (row.depositStatus === 'restituee') return { mode: 'text', key: 'noRetention' };
      if (row.depositStatus === 'retenue' || row.depositStatus === 'partiellement_retenue') return { mode: 'text', key: 'retention' };
      return { mode: 'text', key: 'closedFile' };
  }
}

const two = (n: number) => String(n).padStart(2, '0');

/** « 4 j 02:38:20 » (le jour n'apparaît que s'il y en a). */
export function formatCountdown(totalSeconds: number): string {
  let sec = Math.max(0, Math.floor(totalSeconds));
  const d = Math.floor(sec / 86400); sec -= d * 86400;
  const h = Math.floor(sec / 3600); sec -= h * 3600;
  const m = Math.floor(sec / 60);
  const r = sec - m * 60;
  return `${d ? `${d} j ` : ''}${two(h)}:${two(m)}:${two(r)}`;
}

/** Avancement de la barre (0–100). */
export function progressOf(row: TicketRow, nowMs: number): number {
  switch (kindOf(row.displayStatus)) {
    case 'late': case 'close': case 'done': return 100;
    case 'next': case 'cancelled': return 0;
    default: {
      const start = Date.parse(row.departedAt ?? row.start);
      const end = Date.parse(row.end);
      if (!(end > start)) return 0;
      return Math.round(Math.min(1, Math.max(0, (nowMs - start) / (end - start))) * 100);
    }
  }
}

/** « jour 3 sur 7 » pour une location en route : jour courant et durée. */
export function dayOfRental(row: TicketRow, nowMs: number): { day: number; total: number } {
  const start = Date.parse(row.departedAt ?? row.start);
  const day = Math.floor(Math.max(0, nowMs - start) / 86400000) + 1;
  return { day: Math.min(day, Math.max(1, row.days)), total: Math.max(1, row.days) };
}

export type TicketAction = { labelKey: 'callAndRemind' | 'prepareReturn' | 'openTicket' | 'validateAndClose' | 'prepareDeparture' | 'viewFile'; href: string; call: boolean };

/** Bouton principal selon le statut (la carte entière ouvre toujours la fiche). */
export function actionOf(row: TicketRow): TicketAction {
  const fiche = `/locations/${row.id}`;
  switch (kindOf(row.displayStatus)) {
    case 'late': return { labelKey: 'callAndRemind', href: fiche, call: !!row.customerPhone };
    case 'today': return { labelKey: 'prepareReturn', href: `/retour/${row.id}/etat`, call: false };
    case 'run': return { labelKey: 'openTicket', href: fiche, call: false };
    case 'close': return { labelKey: 'validateAndClose', href: `/retour/${row.id}/retenue`, call: false };
    case 'next': return { labelKey: 'prepareDeparture', href: `/depart/${row.id}/documents`, call: false };
    default: return { labelKey: 'viewFile', href: fiche, call: false };
  }
}

/** Numéros de page affichés (…) comme dans la maquette : 1 2 3 4 … N, 1 … n-3 n-2 n-1 n, ou 1 … page … N. */
export function pageNumbers(page: number, pageCount: number): (number | '…')[] {
  if (pageCount <= 5) return Array.from({ length: pageCount }, (_, i) => i + 1);
  if (page <= 3) return [1, 2, 3, 4, '…', pageCount];
  if (page >= pageCount - 2) return [1, '…', pageCount - 3, pageCount - 2, pageCount - 1, pageCount];
  return [1, '…', page, '…', pageCount];
}

export function pageCountOf(total: number, per: number = PAGE_SIZE): number {
  return Math.max(1, Math.ceil(total / per));
}

/** « Locations 11 à 20 sur 48 » : bornes (début, fin) pour une page. */
export function rangeOf(page: number, total: number, per: number = PAGE_SIZE): { from: number; to: number } {
  if (total === 0) return { from: 0, to: 0 };
  return { from: (page - 1) * per + 1, to: Math.min(page * per, total) };
}

/** Ligne SQL (snake_case) → billet. */
export function rowFromRpc(r: Record<string, unknown>): TicketRow {
  const num = (v: unknown) => (v === null || v === undefined ? null : Number(v));
  return {
    id: r.id as string,
    numero: r.numero as string,
    displayStatus: r.display_status as RentalDisplayStatus,
    customerName: (r.customer_name as string | null) ?? null,
    customerPhone: (r.customer_phone as string | null) ?? null,
    vehicleId: (r.vehicle_id as string | null) ?? null,
    photoPath: (r.photo_path as string | null) ?? null,
    vehicleLabel: (r.vehicle_label as string) ?? '',
    plate: (r.plate as string) ?? '',
    start: r.date_debut_prevue as string,
    end: r.date_fin_prevue as string,
    departedAt: (r.date_depart_reel as string | null) ?? null,
    returnedAt: (r.date_retour_reel as string | null) ?? null,
    days: Number(r.duree_jours ?? 1),
    contractStatus: (r.contract_status as string | null) ?? null,
    depositStatus: (r.deposit_status as string | null) ?? null,
    caution: num(r.caution_montant),
    retained: num(r.montant_retenu),
    amountsVisible: r.amounts_visible === true,
    paymentStatus: (r.payment_status as string | null) ?? null,
    balanceDue: num(r.balance_due),
    advance: num(r.acompte_prevu),
    closureReason: (['retenue', 'caution', 'paiement'].includes(r.closure_reason as string) ? r.closure_reason : null) as TicketRow['closureReason'],
    retentionProposed: num(r.retention_proposed),
    cancelledAt: (r.cancelled_at as string | null) ?? null,
    cancelReason: (r.cancel_reason as string | null) ?? null,
    cancelledBy: (r.cancelled_by as string | null) ?? null,
  };
}

/** Le contrat est-il à signer (pas encore signé) ? Pour la note « contrat à signer » d'un départ à venir. */
export function contractToSign(row: TicketRow): boolean {
  return row.contractStatus === null || ['brouillon', 'pret_a_signer'].includes(row.contractStatus);
}
