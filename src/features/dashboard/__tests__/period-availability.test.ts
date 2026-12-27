import type { RentalWithVehicle } from '@/features/rentals/availability';

import { defaultPeriod, periodAvailability, periodDays, periodProblem } from '../period-availability';

const NOW = new Date(2030, 5, 10, 10, 0); // 10 juin 2030, 10 h (heure locale)
const car = (id: string, statut = 'disponible') => ({ id, statut, archivedAt: null as string | null });
const rental = (vehicleId: string, start: string, end: string, statut: RentalWithVehicle['statut'] = 'confirmee'): RentalWithVehicle => ({ id: `${vehicleId}-${start}`, vehicleId, statut, dateDebutPrevue: new Date(`${start}T09:00:00`).toISOString(), dateFinPrevue: new Date(`${end}T18:00:00`).toISOString() });

describe('disponibilités de l’accueil sur une période', () => {
  it('par défaut : aujourd’hui et les deux jours suivants', () => {
    expect(defaultPeriod(NOW)).toEqual({ from: '2030-06-10', to: '2030-06-12' });
    expect(periodDays(defaultPeriod(NOW))).toBe(3);
  });

  it('refuse une période absurde, avant aujourd’hui ou à l’envers', () => {
    expect(periodProblem({ from: '2030-06-10', to: '2030-06-12' }, NOW)).toBeNull();
    expect(periodProblem({ from: '2030-06-10', to: '2030-06-10' }, NOW)).toBeNull(); // même jour : autorisé
    expect(periodProblem({ from: '2030-06-12', to: '2030-06-10' }, NOW)).toBe('order');
    expect(periodProblem({ from: '2030-06-09', to: '2030-06-12' }, NOW)).toBe('past');
    expect(periodProblem({ from: '12/06', to: '2030-06-12' }, NOW)).toBe('invalid');
  });

  it('une voiture libre aujourd’hui mais réservée le lendemain n’est PAS proposée', () => {
    const { free, busy } = periodAvailability([car('a'), car('b')], [rental('b', '2030-06-11', '2030-06-11')], { from: '2030-06-10', to: '2030-06-12' }, NOW);
    expect(free.map((f) => f.vehicle.id)).toEqual(['a']);
    expect(busy.map((b) => b.vehicle.id)).toEqual(['b']);
    expect(busy[0].reason.kind).toBe('booked');
  });

  it('dit jusqu’à quand la voiture est libre (prochaine réservation après la période)', () => {
    const { free } = periodAvailability([car('a'), car('c')], [rental('a', '2030-06-20', '2030-06-22')], { from: '2030-06-10', to: '2030-06-12' }, NOW);
    expect(free.find((f) => f.vehicle.id === 'a')?.nextBooking).toBe(new Date('2030-06-20T09:00:00').toISOString());
    expect(free.find((f) => f.vehicle.id === 'c')?.nextBooking).toBeNull();
  });

  it('entretien, indisponible : occupées avec leur raison ; archivées : jamais montrées', () => {
    const archived = { ...car('z'), archivedAt: '2030-01-01T00:00:00Z' };
    const { free, busy } = periodAvailability([car('m', 'maintenance'), car('i', 'indisponible'), archived], [], { from: '2030-06-10', to: '2030-06-12' }, NOW);
    expect(free).toEqual([]);
    expect(busy.map((b) => b.reason.kind).sort()).toEqual(['indisponible', 'maintenance']);
  });
});
