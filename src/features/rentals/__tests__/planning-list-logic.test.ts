import type { Rental } from '../types';
import { filterPlanningRentals, overlapsPeriod, planningCounts } from '../planning-list-logic';

const r = (id: string, vehicleId: string, start: string, end: string, statut: Rental['statut'] = 'confirmee'): Rental =>
  ({ id, vehicleId, statut, dateDebutPrevue: new Date(`${start}T09:00:00`).toISOString(), dateFinPrevue: new Date(`${end}T18:00:00`).toISOString() }) as unknown as Rental;

const rentals = [r('a', 'v1', '2030-06-12', '2030-06-14'), r('b', 'v2', '2030-06-01', '2030-06-03', 'terminee'), r('c', 'v1', '2030-06-20', '2030-06-22', 'annulee'), r('d', 'v2', '2030-06-10', '2030-06-11', 'en_cours')];
const none = { status: 'tous', vehicleId: 'tous', period: null } as const;

describe('liste Locations du Planning', () => {
  it('sans filtre : tout, de la plus proche à la plus lointaine', () => {
    expect(filterPlanningRentals(rentals, none).map((x) => x.id)).toEqual(['b', 'd', 'a', 'c']);
  });
  it('filtre par statut et par véhicule', () => {
    expect(filterPlanningRentals(rentals, { ...none, status: 'en_cours' }).map((x) => x.id)).toEqual(['d']);
    expect(filterPlanningRentals(rentals, { ...none, vehicleId: 'v1' }).map((x) => x.id)).toEqual(['a', 'c']);
  });
  it('filtre par période (une location qui chevauche compte)', () => {
    expect(filterPlanningRentals(rentals, { ...none, period: { start: '2030-06-11', end: '2030-06-12' } }).map((x) => x.id)).toEqual(['d', 'a']);
    expect(overlapsPeriod(rentals[0], null)).toBe(true);
    expect(overlapsPeriod(rentals[0], { start: '2030-06-15', end: '2030-06-16' })).toBe(false);
  });
  it('compteurs : en cours, à venir, terminées (annulées exclues)', () => {
    expect(planningCounts(rentals)).toEqual({ ongoing: 1, upcoming: 1, done: 1 });
  });
});
