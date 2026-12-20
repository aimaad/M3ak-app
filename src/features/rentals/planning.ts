import { BLOCKING_RENTAL_STATUSES } from './status-transitions';
import type { DateRange, RentalWithVehicle } from './availability';

/** Jour local (AAAA-MM-JJ) d'une date. */
export function localDayKey(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** Période choisie dans le planning : du début du premier jour à la fin du dernier (heure locale). */
export function periodRange(startDay: string, endDay: string): DateRange {
  return { start: new Date(`${startDay}T00:00:00`).toISOString(), end: new Date(`${endDay}T23:59:59`).toISOString() };
}

/**
 * Choix de période par touches successives : 1re touche = ce jour ; 2e touche (même jour ou après) = fin de période ;
 * 2e touche avant le début = nouveau début ; 3e touche = on repart d'un seul jour.
 */
export function nextPeriod(current: { start: string; end: string } | null, tapped: string): { start: string; end: string } {
  if (!current || current.start !== current.end) return { start: tapped, end: tapped };
  if (tapped < current.start) return { start: tapped, end: tapped };
  return { start: current.start, end: tapped };
}

/** Début de la prochaine réservation de cette voiture après la période (null = libre sans limite). */
export function nextBookingStart(vehicleId: string, rentals: RentalWithVehicle[], afterIso: string): string | null {
  const after = Date.parse(afterIso);
  let best: string | null = null;
  for (const r of rentals) {
    if (r.vehicleId !== vehicleId || !BLOCKING_RENTAL_STATUSES.includes(r.statut)) continue;
    if (Date.parse(r.dateDebutPrevue) < after) continue;
    if (best === null || Date.parse(r.dateDebutPrevue) < Date.parse(best)) best = r.dateDebutPrevue;
  }
  return best;
}
