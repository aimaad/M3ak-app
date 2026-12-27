/**
 * « Disponibilités » de l'accueil sur une période choisie (du … au …). Même règle que l'écran de réservation
 * (`vehicleAvailability`) avec les mêmes heures par défaut : une voiture proposée ici est donc libre aussi dans la réservation.
 * Fonctions pures : « maintenant » est un paramètre.
 */
import { vehicleAvailability, type RentalWithVehicle, type UnavailableReason, type VehicleForAvailability } from '@/features/rentals/availability';
import { addDays, localDay } from '@/features/rentals/booking/day-availability';
import { DEFAULT_DEPARTURE_HOUR, DEFAULT_RETURN_HOUR, toISO } from '@/features/rentals/booking/draft';
import { nextBookingStart } from '@/features/rentals/planning';

/** Durée par défaut proposée à l'ouverture : aujourd'hui et les deux jours suivants. */
export const DEFAULT_PERIOD_DAYS = 2;

export type Period = { from: string; to: string };
export type PeriodProblem = 'invalid' | 'order' | 'past';

export function defaultPeriod(now: Date = new Date()): Period {
  const from = localDay(now);
  return { from, to: addDays(from, DEFAULT_PERIOD_DAYS) };
}

const DAY = /^\d{4}-\d{2}-\d{2}$/;

/** Ce qui empêche de calculer la période, ou null si elle est correcte (départ pas avant aujourd'hui, retour pas avant le départ). */
export function periodProblem(period: Period, now: Date = new Date()): PeriodProblem | null {
  if (!DAY.test(period.from) || !DAY.test(period.to) || Number.isNaN(Date.parse(period.from)) || Number.isNaN(Date.parse(period.to))) return 'invalid';
  if (period.to < period.from) return 'order';
  if (period.from < localDay(now)) return 'past';
  return null;
}

/** Nombre de jours de la période, bornes comprises. */
export function periodDays(period: Period): number {
  const [fy, fm, fd] = period.from.split('-').map(Number);
  const [ty, tm, td] = period.to.split('-').map(Number);
  return Math.round((new Date(ty, tm - 1, td).getTime() - new Date(fy, fm - 1, fd).getTime()) / 86_400_000) + 1;
}

export type FreeVehicle<V> = { vehicle: V; /** Début de la prochaine réservation après la période ; null = aucune. */ nextBooking: string | null };
export type BusyVehicle<V> = { vehicle: V; reason: UnavailableReason };

export function periodAvailability<V extends VehicleForAvailability>(
  vehicles: V[],
  rentals: RentalWithVehicle[],
  period: Period,
  now: Date = new Date()
): { free: FreeVehicle<V>[]; busy: BusyVehicle<V>[] } {
  const range = { start: toISO(period.from, DEFAULT_DEPARTURE_HOUR), end: toISO(period.to, DEFAULT_RETURN_HOUR) };
  const { available, unavailable } = vehicleAvailability(vehicles, rentals, range, now);
  return {
    free: available.map((vehicle) => ({ vehicle, nextBooking: nextBookingStart(vehicle.id, rentals, range.end) })),
    // Les véhicules archivés ne sont plus dans le parc : on ne les montre pas.
    busy: unavailable.filter((u) => u.reason.kind !== 'archived').map((u) => ({ vehicle: u.vehicle, reason: u.reason })),
  };
}
