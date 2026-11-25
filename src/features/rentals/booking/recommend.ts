import type { RentalWithVehicle } from '../availability';
import { BLOCKING_RENTAL_STATUSES } from '../status-transitions';
import { addDays, localDay } from './day-availability';

type Candidate = { id: string; categorie: string | null; kilometrage: number };
type History = RentalWithVehicle & { createdAt?: string };

export type Recommendation = { vehicleId: string; scope: 'category' | 'all' };

const MS_PER_DAY = 86_400_000;
/** Jours loués par la voiture sur les `days` derniers jours (les locations annulées ne comptent pas). */
function daysRented(rentals: History[], vehicleId: string, since: Date, now: Date): number {
  let total = 0;
  for (const rental of rentals) {
    if (rental.vehicleId !== vehicleId || rental.statut === 'annulee') continue;
    const start = Math.max(new Date(rental.dateDebutPrevue).getTime(), since.getTime());
    const end = Math.min(new Date(rental.dateFinPrevue).getTime(), now.getTime());
    if (end > start) total += (end - start) / MS_PER_DAY;
  }
  return total;
}

/**
 * Voiture conseillée parmi les voitures LIBRES : on prend la catégorie la plus demandée sur 90 jours, puis, dans cette
 * catégorie, la voiture la moins louée sur 30 jours (usure égale) ; à égalité, la moins kilométrée. Pas de conseil s'il ne
 * reste qu'une voiture (rien à départager). `scope` dit si la règle a pu s'appliquer à la catégorie ou à toutes les voitures.
 */
export function recommendVehicle(free: Candidate[], rentals: History[], allVehicles: Candidate[], now: Date = new Date()): Recommendation | null {
  if (free.length < 2) return null;
  const since90 = new Date(`${addDays(localDay(now), -90)}T00:00:00`);
  const since30 = new Date(`${addDays(localDay(now), -30)}T00:00:00`);
  const category = new Map(allVehicles.map((vehicle) => [vehicle.id, vehicle.categorie ?? 'autre']));

  const demand = new Map<string, number>();
  for (const rental of rentals) {
    if (rental.statut === 'annulee' || (!BLOCKING_RENTAL_STATUSES.includes(rental.statut) && rental.statut !== 'terminee')) continue;
    if (new Date(rental.dateDebutPrevue) < since90 || new Date(rental.dateDebutPrevue) > now) continue;
    const cat = category.get(rental.vehicleId);
    if (cat) demand.set(cat, (demand.get(cat) ?? 0) + 1);
  }
  const freeCategories = new Set(free.map((vehicle) => vehicle.categorie ?? 'autre'));
  const topCategory = [...demand.entries()].filter(([cat]) => freeCategories.has(cat)).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0]?.[0];

  const pool = topCategory ? free.filter((vehicle) => (vehicle.categorie ?? 'autre') === topCategory) : free;
  const ranked = [...pool].sort((a, b) => daysRented(rentals, a.id, since30, now) - daysRented(rentals, b.id, since30, now) || a.kilometrage - b.kilometrage || a.id.localeCompare(b.id));
  return ranked[0] ? { vehicleId: ranked[0].id, scope: topCategory ? 'category' : 'all' } : null;
}
