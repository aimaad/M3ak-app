import type { RentalWithVehicle } from '../availability';
import { nextBookingStart, nextPeriod, periodRange } from '../planning';

const r = (vehicleId: string, start: string, end: string, statut: RentalWithVehicle['statut'] = 'confirmee'): RentalWithVehicle => ({ id: vehicleId + start, vehicleId, dateDebutPrevue: start, dateFinPrevue: end, statut });

describe('planning : période', () => {
  it('une touche = un jour ; deux touches = une période ; une troisième repart de zéro', () => {
    const one = nextPeriod(null, '2032-01-10');
    expect(one).toEqual({ start: '2032-01-10', end: '2032-01-10' });
    const two = nextPeriod(one, '2032-01-14');
    expect(two).toEqual({ start: '2032-01-10', end: '2032-01-14' });
    expect(nextPeriod(two, '2032-01-20')).toEqual({ start: '2032-01-20', end: '2032-01-20' });
  });
  it('une 2e touche avant le début devient le nouveau début', () => {
    expect(nextPeriod({ start: '2032-01-10', end: '2032-01-10' }, '2032-01-05')).toEqual({ start: '2032-01-05', end: '2032-01-05' });
  });
  it('la période couvre les jours entiers', () => {
    const p = periodRange('2032-01-10', '2032-01-11');
    expect(Date.parse(p.end) - Date.parse(p.start)).toBeGreaterThan(47 * 3600_000);
  });
});

describe('planning : prochaine réservation', () => {
  const rentals = [r('v1', '2032-01-20T10:00:00Z', '2032-01-22T10:00:00Z'), r('v1', '2032-01-15T10:00:00Z', '2032-01-16T10:00:00Z'), r('v1', '2032-01-18T10:00:00Z', '2032-01-19T10:00:00Z', 'annulee'), r('v2', '2032-01-12T10:00:00Z', '2032-01-13T10:00:00Z')];
  it('la plus proche après la période, hors annulées et autres voitures', () => {
    expect(nextBookingStart('v1', rentals, '2032-01-11T00:00:00Z')).toBe('2032-01-15T10:00:00Z');
    expect(nextBookingStart('v1', rentals, '2032-01-17T00:00:00Z')).toBe('2032-01-20T10:00:00Z');
  });
  it('rien après = libre sans limite', () => {
    expect(nextBookingStart('v1', rentals, '2032-02-01T00:00:00Z')).toBeNull();
  });
});
