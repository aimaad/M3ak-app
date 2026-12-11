/**
 * Priorités de l'accueil : seulement ce qui est ANORMAL aujourd'hui. Ordre de tri fixe (le plus urgent d'abord) :
 * retards et conflits (même rang) > véhicules « À régulariser » (assurance ou visite expirée) > impayés > documents expirés > entretiens en retard > véhicules à l'arrêt. Les impayés (« trésorerie ») ne sont
 * proposés qu'au propriétaire. L'écran n'affiche que les 3 premières ; le compteur donne le total.
 */
export type PriorityKind = 'late' | 'conflict' | 'regularize' | 'priceReview' | 'redoDocument' | 'unpaid' | 'documents' | 'maintenance' | 'stopped';

export type Priority = {
  kind: PriorityKind;
  /** Nombre d'éléments concernés (retours, dossiers, documents…). */
  count: number;
  /** Montant en MAD (impayés seulement). */
  amount?: number;
  /** Conflit : la réservation menacée la plus proche (ouverte par la carte). */
  rentalId?: string;
};

export const MAX_PRIORITY_CARDS = 3;

export type PriorityInput = {
  /** Propriétaire : voit la carte « Trésorerie ». */
  showMoney: boolean;
  lateReturns: number;
  /** Réservations menacées par un retard (voir `conflicts` dans availability.ts). */
  conflicts: { count: number; firstRentalId: string | null };
  unpaid: { count: number; total: number };
  /** Locations dont le prix est à revoir (départ avancé) : seulement pour qui peut modifier les montants (le serveur filtre). */
  priceReviews?: { count: number; firstRentalId: string | null };
  /** PDF (contrat, avenant, reçu) qui ont échoué après 3 essais : seulement pour le responsable (le serveur filtre). */
  documentFailures?: { count: number; firstRentalId: string | null };
  /** Véhicules dont l'assurance ou la visite technique est expirée (« À régulariser »). */
  toRegularize?: number;
  expiredDocuments: number;
  overdueMaintenance: number;
  stoppedVehicles: number;
};

export function buildPriorities(input: PriorityInput): Priority[] {
  const all: Priority[] = [];
  if (input.lateReturns > 0) all.push({ kind: 'late', count: input.lateReturns });
  if (input.conflicts.count > 0)
    all.push({ kind: 'conflict', count: input.conflicts.count, ...(input.conflicts.firstRentalId ? { rentalId: input.conflicts.firstRentalId } : {}) });
  if ((input.toRegularize ?? 0) > 0) all.push({ kind: 'regularize', count: input.toRegularize as number });
  if (input.priceReviews && input.priceReviews.count > 0)
    all.push({ kind: 'priceReview', count: input.priceReviews.count, ...(input.priceReviews.firstRentalId ? { rentalId: input.priceReviews.firstRentalId } : {}) });
  if (input.documentFailures && input.documentFailures.count > 0)
    all.push({ kind: 'redoDocument', count: input.documentFailures.count, ...(input.documentFailures.firstRentalId ? { rentalId: input.documentFailures.firstRentalId } : {}) });
  if (input.showMoney && input.unpaid.count > 0)
    all.push({ kind: 'unpaid', count: input.unpaid.count, amount: input.unpaid.total });
  if (input.expiredDocuments > 0) all.push({ kind: 'documents', count: input.expiredDocuments });
  if (input.overdueMaintenance > 0)
    all.push({ kind: 'maintenance', count: input.overdueMaintenance });
  if (input.stoppedVehicles > 0) all.push({ kind: 'stopped', count: input.stoppedVehicles });
  return all;
}

/** Cartes affichées (3 au maximum) ; `total` = nombre de priorités, affiché dans le compteur. */
export function visiblePriorities(priorities: Priority[]): { cards: Priority[]; total: number } {
  return { cards: priorities.slice(0, MAX_PRIORITY_CARDS), total: priorities.length };
}

/** Écran ouvert par chaque priorité (liste des éléments concernés ; un conflit ouvre la réservation menacée). */
export function priorityHref(priority: Priority): string {
  switch (priority.kind) {
    case 'late':
      return '/accueil/retards';
    case 'conflict':
      return priority.rentalId ? `/locations/${priority.rentalId}` : '/accueil/retards';
    case 'regularize':
      return '/flotte?regulariser=1';
    case 'priceReview':
      return priority.rentalId ? `/locations/${priority.rentalId}` : '/locations';
    case 'redoDocument':
      return priority.rentalId ? `/locations/${priority.rentalId}/documents` : '/locations';
    case 'unpaid':
      return '/accueil/impayes';
    case 'documents':
      return '/accueil/documents';
    case 'maintenance':
      return '/maintenance';
    case 'stopped':
      return '/accueil/vehicules-a-l-arret';
  }
}
