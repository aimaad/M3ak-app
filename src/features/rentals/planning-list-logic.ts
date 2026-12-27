/** Logique pure de la liste « Locations » du Planning : filtres (statut, véhicule, période), compteurs du bandeau. */
import { localDay } from './booking/day-availability';
import type { Rental, RentalStatus } from './types';

export type PlanningPeriod = { start: string; end: string } | null;
export type PlanningFilters = { status: 'tous' | RentalStatus; vehicleId: 'tous' | string; period: PlanningPeriod };

/** Une location touche la période si elle commence avant la fin ET finit après le début (jours calendaires, heure locale). */
export function overlapsPeriod(rental: Pick<Rental, 'dateDebutPrevue' | 'dateFinPrevue'>, period: PlanningPeriod): boolean {
  if (!period) return true;
  return localDay(rental.dateDebutPrevue) <= period.end && localDay(rental.dateFinPrevue) >= period.start;
}

/** Les locations visibles, de la plus proche à la plus lointaine (début prévu). */
export function filterPlanningRentals(rentals: readonly Rental[], filters: PlanningFilters): Rental[] {
  return rentals
    .filter((r) => (filters.status === 'tous' || r.statut === filters.status) && (filters.vehicleId === 'tous' || r.vehicleId === filters.vehicleId) && overlapsPeriod(r, filters.period))
    .sort((a, b) => a.dateDebutPrevue.localeCompare(b.dateDebutPrevue));
}

export type PlanningCounts = { ongoing: number; upcoming: number; done: number };

/** Compteurs du bandeau : en cours, à venir (à confirmer, confirmées, réservées), terminées. Les annulées ne comptent dans aucun. */
export function planningCounts(rentals: readonly Pick<Rental, 'statut'>[]): PlanningCounts {
  const counts: PlanningCounts = { ongoing: 0, upcoming: 0, done: 0 };
  for (const { statut } of rentals) {
    if (statut === 'en_cours') counts.ongoing += 1;
    else if (statut === 'terminee') counts.done += 1;
    else if (statut !== 'annulee') counts.upcoming += 1;
  }
  return counts;
}
