import { BLOCKING_RENTAL_STATUSES } from './status-transitions';
import type { RentalStatus } from './types';

export type DateRange = { start: string; end: string };

export type RentalForAvailability = {
  id: string;
  dateDebutPrevue: string;
  dateFinPrevue: string;
  statut: RentalStatus;
  /** Réservation à réaffecter (la voiture prévue n'est pas rentrée à temps) : migration 0100. */
  reassignReason?: 'late_return' | null;
};

function isBlocking(statut: RentalStatus): boolean {
  return BLOCKING_RENTAL_STATUSES.includes(statut);
}

/** Instants comparés en millisecondes : la base renvoie « …+00:00 », JavaScript « …000Z », et comparer les textes n'est pas fiable. */
function rangesOverlap(a: DateRange, b: DateRange): boolean {
  const [aStart, aEnd, bStart, bEnd] = [a.start, a.end, b.start, b.end].map((value) => new Date(value).getTime());
  return aStart < bEnd && bStart < aEnd;
}

/**
 * true si la période proposée chevauche une réservation qui bloque la voiture
 * (en attente de confirmation, confirmée, en cours, ou l'ancien statut
 * "reservee") : voir BLOCKING_RENTAL_STATUSES dans status-transitions.ts.
 * La protection définitive contre les accès concurrents est assurée côté base
 * (contrainte d'exclusion de la migration 0014 et déclencheur de la migration
 * 0056) : cette fonction ne sert qu'à donner un retour immédiat dans l'interface.
 */
export function hasBookingConflict(
  existingRentals: RentalForAvailability[],
  range: DateRange,
  excludeRentalId?: string
): boolean {
  return existingRentals.some((rental) => {
    if (rental.id === excludeRentalId) return false;
    if (!isBlocking(rental.statut)) return false;
    return rangesOverlap(
      { start: rental.dateDebutPrevue, end: rental.dateFinPrevue },
      range
    );
  });
}

function eachDate(start: string, end: string): string[] {
  const dates: string[] = [];
  const cursor = new Date(`${start.slice(0, 10)}T00:00:00Z`);
  const endDate = new Date(`${end.slice(0, 10)}T00:00:00Z`);
  while (cursor <= endDate) {
    dates.push(cursor.toISOString().slice(0, 10));
    cursor.setUTCDate(cursor.getUTCDate() + 1);
  }
  return dates;
}

/** Liste (YYYY-MM-DD) de tous les jours occupés par des réservations bloquantes, pour affichage calendrier. */
export function bookedDates(existingRentals: RentalForAvailability[]): string[] {
  const dates = new Set<string>();
  for (const rental of existingRentals) {
    if (!isBlocking(rental.statut)) continue;
    for (const date of eachDate(rental.dateDebutPrevue, rental.dateFinPrevue)) {
      dates.add(date);
    }
  }
  return Array.from(dates).sort();
}

export type VehicleForAvailability = {
  id: string;
  statut: string;
  archivedAt: string | null;
};

export type RentalWithVehicle = RentalForAvailability & { vehicleId: string };

export type UnavailableReason =
  | { kind: 'booked'; freeFrom: string; /** Une des réservations qui bloquent est « à réaffecter ». */ toReassign?: true }
  | { kind: 'late'; expectedSince: string }
  | { kind: 'maintenance' }
  | { kind: 'indisponible' }
  | { kind: 'archived' };

/** Un retour en retard bloque les périodes qui commencent dans les 24 heures. */
export const LATE_WINDOW_MS = 24 * 60 * 60 * 1000;

export type VehicleAvailability<V extends VehicleForAvailability> = {
  available: V[];
  unavailable: { vehicle: V; reason: UnavailableReason }[];
};

/**
 * Pour une période choisie par le client, sépare les véhicules libres de ceux qui ne le sont pas, avec la raison :
 * déjà réservé (et à partir de quand il se libère), en maintenance, indisponible ou archivé. L'employé choisit
 * ainsi la voiture parmi celles qui peuvent vraiment être louées, au lieu de découvrir le conflit après coup.
 */
export function vehicleAvailability<V extends VehicleForAvailability>(
  vehicles: V[],
  rentals: RentalWithVehicle[],
  range: DateRange,
  now: Date = new Date()
): VehicleAvailability<V> {
  const available: V[] = [];
  const unavailable: VehicleAvailability<V>['unavailable'] = [];
  for (const vehicle of vehicles) {
    if (vehicle.archivedAt) {
      unavailable.push({ vehicle, reason: { kind: 'archived' } });
      continue;
    }
    if (vehicle.statut === 'maintenance') {
      unavailable.push({ vehicle, reason: { kind: 'maintenance' } });
      continue;
    }
    if (vehicle.statut === 'indisponible') {
      unavailable.push({ vehicle, reason: { kind: 'indisponible' } });
      continue;
    }
    const conflicts = rentals.filter(
      (rental) => rental.vehicleId === vehicle.id && isBlocking(rental.statut) && rangesOverlap({ start: rental.dateDebutPrevue, end: rental.dateFinPrevue }, range)
    );
    if (conflicts.length > 0) {
      const freeFrom = conflicts.reduce((latest, rental) => (new Date(rental.dateFinPrevue).getTime() > new Date(latest).getTime() ? rental.dateFinPrevue : latest), conflicts[0].dateFinPrevue);
      unavailable.push({ vehicle, reason: conflicts.some((rental) => rental.reassignReason) ? { kind: 'booked', freeFrom, toReassign: true } : { kind: 'booked', freeFrom } });
      continue;
    }
    // Retour en retard : la voiture n'est pas rentrée alors que son retour prévu est passé. Elle bloque les périodes qui commencent dans les 24 prochaines heures
    // (même règle que la base : migration 0109).
    const late = rentals.find(
      (rental) => rental.vehicleId === vehicle.id && rental.statut === 'en_cours' && new Date(rental.dateFinPrevue).getTime() < now.getTime() && new Date(range.start).getTime() < now.getTime() + LATE_WINDOW_MS
    );
    if (late) {
      unavailable.push({ vehicle, reason: { kind: 'late', expectedSince: late.dateFinPrevue } });
    } else {
      available.push(vehicle);
    }
  }
  return { available, unavailable };
}

/**
 * Identifiants des locations qui chevauchent une autre location active de la MÊME voiture (doubles réservations créées
 * avant la règle de la migration 0056, ou en attente). Elles sont signalées dans l'app pour que l'employé annule ou
 * déplace l'une des deux.
 */
export function overlappingRentalIds(rentals: RentalWithVehicle[]): Set<string> {
  const byVehicle = new Map<string, RentalWithVehicle[]>();
  for (const rental of rentals) {
    if (!isBlocking(rental.statut)) continue;
    const list = byVehicle.get(rental.vehicleId) ?? [];
    list.push(rental);
    byVehicle.set(rental.vehicleId, list);
  }
  const overlapping = new Set<string>();
  for (const list of byVehicle.values()) {
    for (let i = 0; i < list.length; i++) {
      for (let j = i + 1; j < list.length; j++) {
        if (rangesOverlap({ start: list[i].dateDebutPrevue, end: list[i].dateFinPrevue }, { start: list[j].dateDebutPrevue, end: list[j].dateFinPrevue })) {
          overlapping.add(list[i].id);
          overlapping.add(list[j].id);
        }
      }
    }
  }
  return overlapping;
}

/**
 * Réservations « à réaffecter » qui bloquent des voitures pour la période, avec les voitures libres que l'on peut leur proposer à la place
 * (même période, sans compter la réservation elle-même ni sa voiture actuelle). Clé : identifiant de la voiture bloquée.
 */
export function reassignProposals<V extends VehicleForAvailability>(
  vehicles: V[],
  rentals: RentalWithVehicle[],
  range: DateRange,
  now: Date = new Date()
): Map<string, { rentalId: string; proposals: V[] }[]> {
  const result = new Map<string, { rentalId: string; proposals: V[] }[]>();
  for (const rental of rentals) {
    if (!rental.reassignReason || !isBlocking(rental.statut) || !rangesOverlap({ start: rental.dateDebutPrevue, end: rental.dateFinPrevue }, range)) continue;
    const others = rentals.filter((other) => other.id !== rental.id);
    const proposals = vehicleAvailability(vehicles.filter((vehicle) => vehicle.id !== rental.vehicleId), others, { start: rental.dateDebutPrevue, end: rental.dateFinPrevue }, now).available;
    result.set(rental.vehicleId, [...(result.get(rental.vehicleId) ?? []), { rentalId: rental.id, proposals }]);
  }
  return result;
}
