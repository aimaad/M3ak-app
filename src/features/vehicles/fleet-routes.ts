import type { Rental } from '@/features/rentals/types';

export type FleetHref = { pathname: string; params?: Record<string, string> };

/** Dernière location terminée d'un véhicule (retour réel le plus récent), ou null. */
export function lastReturnedRental(vehicleId: string, rentals: Rental[]): Rental | null {
  let best: Rental | null = null;
  for (const rental of rentals) {
    if (rental.vehicleId !== vehicleId || rental.statut !== 'terminee' || !rental.dateRetourReel) continue;
    if (!best || new Date(rental.dateRetourReel).getTime() > new Date(best.dateRetourReel as string).getTime()) best = rental;
  }
  return best;
}

/**
 * « Inspecter » : lance DIRECTEMENT l'inspection de l'application (celle du départ et du retour : tour de la voiture, intérieur, carte des dommages) sur la dernière
 * location terminée, comme inspection de retour. À la fin, on revient à `returnTo` (la liste ou la fiche d'où l'on vient). Sans location, la fiche du véhicule.
 */
export function inspectionHref(vehicleId: string, rentals: Rental[], returnTo?: string): FleetHref {
  const last = lastReturnedRental(vehicleId, rentals);
  if (!last) return { pathname: '/flotte/[id]', params: { id: vehicleId } };
  return { pathname: '/inspection/tour', params: { agencyId: last.agencyId, vehicleId, rentalId: last.id, type: 'retour', ...(returnTo ? { returnTo } : {}) } };
}
