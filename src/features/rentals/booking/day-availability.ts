import { BLOCKING_RENTAL_STATUSES } from '../status-transitions';
import type { RentalWithVehicle, VehicleForAvailability } from '../availability';

/** Niveau d'un jour du calendrier : `few` = 1 ou 2 voitures libres (point jaune), `full` = aucune (point rouge), `ok` = rien à signaler. */
export type DayLevel = 'ok' | 'few' | 'full';
export type DayAvailability = { free: number; level: DayLevel };

/** Seuil « peu de voitures libres » : 1 ou 2 voitures. */
export const FEW_FREE_MAX = 2;

/** Jour local au format AAAA-MM-JJ (le calendrier et les dates saisies sont en heure locale). */
export function localDay(value: Date | string): string {
  const date = typeof value === 'string' ? new Date(value) : value;
  const mm = String(date.getMonth() + 1).padStart(2, '0');
  const dd = String(date.getDate()).padStart(2, '0');
  return `${date.getFullYear()}-${mm}-${dd}`;
}

export function addDays(day: string, count: number): string {
  const [y, m, d] = day.split('-').map(Number);
  return localDay(new Date(y, m - 1, d + count));
}

function eachDay(from: string, to: string): string[] {
  const days: string[] = [];
  for (let cursor = from; cursor <= to; cursor = addDays(cursor, 1)) days.push(cursor);
  return days;
}

/** Une voiture compte dans le parc louable si elle n'est ni archivée, ni en maintenance, ni indisponible (comme `vehicleAvailability`). */
function isBookable(vehicle: VehicleForAvailability): boolean {
  return !vehicle.archivedAt && vehicle.statut !== 'maintenance' && vehicle.statut !== 'indisponible';
}

/**
 * Pour chaque jour de la fenêtre [from, to] (AAAA-MM-JJ), combien de voitures restent libres toute la journée, et le niveau
 * à afficher sous le jour. Une voiture est « prise » un jour si une réservation qui bloque touche ce jour, même quelques
 * heures. Calcul en mémoire à partir des données déjà chargées : une seule passe sur les réservations.
 */
export function dayAvailability(
  vehicles: VehicleForAvailability[],
  rentals: RentalWithVehicle[],
  from: string,
  to: string
): Record<string, DayAvailability> {
  const bookable = new Map(vehicles.filter(isBookable).map((vehicle) => [vehicle.id, vehicle]));
  const busy = new Map<string, Set<string>>();
  for (const day of eachDay(from, to)) busy.set(day, new Set());

  for (const rental of rentals) {
    if (!BLOCKING_RENTAL_STATUSES.includes(rental.statut) || !bookable.has(rental.vehicleId)) continue;
    const first = localDay(rental.dateDebutPrevue);
    const last = localDay(rental.dateFinPrevue);
    if (last < from || first > to) continue;
    for (const day of eachDay(first < from ? from : first, last > to ? to : last)) busy.get(day)?.add(rental.vehicleId);
  }

  const result: Record<string, DayAvailability> = {};
  for (const [day, taken] of busy) {
    const free = Math.max(0, bookable.size - taken.size);
    result[day] = { free, level: free === 0 ? 'full' : free <= FEW_FREE_MAX ? 'few' : 'ok' };
  }
  return result;
}
