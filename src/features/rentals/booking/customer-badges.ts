import type { CustomerDocument } from '@/features/customers/types';

import type { Rental } from '../types';
import { licenceStatus } from './licence';

/** Au-delà de ce nombre de locations terminées, le client est « fidèle ». */
export const LOYAL_FROM = 3;

export type CustomerBadge =
  | { kind: 'licence_expired' }
  | { kind: 'licence_unknown' }
  | { kind: 'loyal' }
  | { kind: 'rentals'; count: number }
  | { kind: 'new' };

/**
 * Pastille d'un client dans la liste, par ordre de priorité : permis expiré à la date de départ, permis à vérifier (non
 * renseigné), puis l'ancienneté : « Fidèle » à partir de 3 locations terminées, « N locations » (2), « Nouveau » (0 ou 1).
 */
export function customerBadge(
  customer: { documents: Pick<CustomerDocument, 'type' | 'expiresAt'>[] },
  rentals: Pick<Rental, 'statut'>[],
  departureDay: string
): CustomerBadge {
  const licence = licenceStatus(customer.documents, departureDay);
  if (licence.status === 'expired') return { kind: 'licence_expired' };
  if (licence.status === 'unknown') return { kind: 'licence_unknown' };
  const done = rentals.filter((rental) => rental.statut === 'terminee').length;
  if (done >= LOYAL_FROM) return { kind: 'loyal' };
  if (done === 2) return { kind: 'rentals', count: done };
  return { kind: 'new' };
}

/** Les `limit` derniers clients ayant loué (locations non annulées), du plus récent au plus ancien, sans doublon. */
export function recentCustomerIds(rentals: Pick<Rental, 'customerId' | 'statut' | 'createdAt'>[], limit = 5): string[] {
  const sorted = rentals.filter((rental) => rental.statut !== 'annulee').sort((a, b) => (b.createdAt ?? '').localeCompare(a.createdAt ?? ''));
  const ids: string[] = [];
  for (const rental of sorted) {
    if (!ids.includes(rental.customerId)) ids.push(rental.customerId);
    if (ids.length === limit) break;
  }
  return ids;
}
