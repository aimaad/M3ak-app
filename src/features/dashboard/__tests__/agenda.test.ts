import type { Rental } from '@/features/rentals/types';

import { agendaEvents, agendaWeek, weekStart } from '../agenda';

const rental = (id: string, start: string, end: string, statut: Rental['statut'] = 'confirmee'): Rental =>
  ({ id, statut, dateDebutPrevue: new Date(`${start}:00`).toISOString(), dateFinPrevue: new Date(`${end}:00`).toISOString() }) as unknown as Rental;

describe('agenda de l’accueil', () => {
  it('semaine : commence le lundi', () => {
    expect(weekStart('2030-06-12')).toBe('2030-06-10'); // mercredi → lundi
    expect(weekStart('2030-06-16')).toBe('2030-06-10'); // dimanche → lundi précédent
    expect(weekStart('2030-06-10')).toBe('2030-06-10');
  });

  it('compte les départs et les retours de chaque jour, sans les annulées', () => {
    const rentals = [
      rental('a', '2030-06-11T09:00', '2030-06-13T18:00'),
      rental('b', '2030-06-11T10:00', '2030-06-11T17:00'),
      rental('c', '2030-06-11T09:00', '2030-06-12T09:00', 'annulee'),
    ];
    const week = agendaWeek(rentals, '2030-06-10');
    expect(week).toHaveLength(7);
    expect(week[1]).toEqual({ key: '2030-06-11', departures: 2, returns: 1 });
    expect(week[3]).toEqual({ key: '2030-06-13', departures: 0, returns: 1 });
    expect(week[0]).toEqual({ key: '2030-06-10', departures: 0, returns: 0 });
  });

  it('événements d’un jour : triés par heure, départ et retour distingués', () => {
    const rentals = [rental('a', '2030-06-11T14:00', '2030-06-14T18:00'), rental('b', '2030-06-09T09:00', '2030-06-11T08:30')];
    const events = agendaEvents(rentals, '2030-06-11');
    expect(events.map((e) => `${e.kind}:${e.rental.id}`)).toEqual(['return:b', 'departure:a']);
    expect(agendaEvents(rentals, '2030-06-12')).toEqual([]);
  });
});
