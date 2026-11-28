/* eslint-disable import/first -- les « jest.mock » doivent précéder les imports */
jest.mock('@/lib/supabase', () => ({ getSupabase: () => ({}) }));

import { bookedDates, reassignProposals, vehicleAvailability, type RentalWithVehicle } from '../availability';
import { initialDraft } from '../booking/draft';
import { slotToDraft } from '../booking/next-slot';

const NOW = new Date('2026-12-01T10:00:00Z');
const car = (id: string, statut = 'disponible') => ({ id, statut, archivedAt: null });
const rental = (over: Partial<RentalWithVehicle> & { id: string; vehicleId: string }): RentalWithVehicle => ({ dateDebutPrevue: '2026-12-10T10:00:00Z', dateFinPrevue: '2026-12-12T18:00:00Z', statut: 'confirmee', ...over });
const range = { start: '2026-12-11T10:00:00Z', end: '2026-12-13T10:00:00Z' };

describe('voitures prises : pourquoi et jusqu’à quand', () => {
  it('louée : jusqu’à la fin de la location (heure comprise)', () => {
    const { unavailable } = vehicleAvailability([car('a')], [rental({ id: 'r1', vehicleId: 'a' })], range, NOW);
    expect(unavailable[0].reason).toEqual({ kind: 'booked', freeFrom: '2026-12-12T18:00:00Z' });
  });
  it('maintenance et indisponible', () => {
    const { unavailable } = vehicleAvailability([car('m', 'maintenance'), car('i', 'indisponible')], [], range, NOW);
    expect(unavailable.map((u) => u.reason.kind)).toEqual(['maintenance', 'indisponible']);
  });
  it('retour en retard : bloque les périodes qui commencent dans les 24 h, pas après', () => {
    const late = rental({ id: 'r2', vehicleId: 'a', statut: 'en_cours', dateDebutPrevue: '2026-11-25T10:00:00Z', dateFinPrevue: '2026-11-30T10:00:00Z' });
    const soon = { start: '2026-12-01T15:00:00Z', end: '2026-12-03T10:00:00Z' };
    expect(vehicleAvailability([car('a')], [late], soon, NOW).unavailable[0].reason).toEqual({ kind: 'late', expectedSince: '2026-11-30T10:00:00Z' });
    expect(vehicleAvailability([car('a')], [late], { start: '2026-12-05T10:00:00Z', end: '2026-12-07T10:00:00Z' }, NOW).available).toHaveLength(1);
  });
  it('une location en cours encore dans les temps ne compte pas comme retard', () => {
    const ok = rental({ id: 'r3', vehicleId: 'a', statut: 'en_cours', dateFinPrevue: '2026-12-20T10:00:00Z' });
    expect(vehicleAvailability([car('a')], [ok], { start: '2026-12-01T15:00:00Z', end: '2026-12-02T10:00:00Z' }, NOW).available).toHaveLength(1);
  });
  it('réservation « à réaffecter » signalée sur la voiture bloquée', () => {
    const flagged = rental({ id: 'r4', vehicleId: 'a', reassignReason: 'late_return' });
    expect(vehicleAvailability([car('a')], [flagged], range, NOW).unavailable[0].reason).toEqual({ kind: 'booked', freeFrom: '2026-12-12T18:00:00Z', toReassign: true });
  });
});

describe('réservations à réaffecter : voitures libres proposées', () => {
  it('propose les voitures libres sur SA période, pas la sienne, pas celles déjà prises', () => {
    const flagged = rental({ id: 'r4', vehicleId: 'a', reassignReason: 'late_return' });
    const other = rental({ id: 'r5', vehicleId: 'c' });
    const map = reassignProposals([car('a'), car('b'), car('c'), car('d', 'maintenance')], [flagged, other], range, NOW);
    expect(map.get('a')?.[0].rentalId).toBe('r4');
    expect(map.get('a')?.[0].proposals.map((v) => v.id)).toEqual(['b']);
  });
  it('rien à proposer quand tout est pris : liste vide, pas d’erreur', () => {
    const flagged = rental({ id: 'r4', vehicleId: 'a', reassignReason: 'late_return' });
    expect(reassignProposals([car('a')], [flagged], range, NOW).get('a')?.[0].proposals).toEqual([]);
  });
  it('sans réservation à réaffecter : aucune entrée', () => {
    expect(reassignProposals([car('a')], [rental({ id: 'r1', vehicleId: 'a' })], range, NOW).size).toBe(0);
  });
});

describe('calendrier : jours pris de la voiture choisie', () => {
  it('liste les jours des réservations qui bloquent, pas ceux d’une réservation annulée', () => {
    const days = bookedDates([rental({ id: 'r1', vehicleId: 'a' }), rental({ id: 'r2', vehicleId: 'a', statut: 'annulee', dateDebutPrevue: '2026-12-20T10:00:00Z', dateFinPrevue: '2026-12-21T10:00:00Z' })]);
    expect(days).toEqual(['2026-12-10', '2026-12-11', '2026-12-12']);
  });
});

describe('décaler mes dates', () => {
  it('un créneau devient jours et heures locales de la réservation', () => {
    const slot = { start: new Date(2026, 11, 12, 18, 0).toISOString(), end: new Date(2026, 11, 14, 18, 30).toISOString() };
    expect(slotToDraft(slot)).toEqual({ start: '2026-12-12', heureDepart: '18:00', end: '2026-12-14', heureRetour: '18:30' });
  });
  it('période venue du chat ou de la fiche : départ et retour préremplis, retour avant départ ignoré', () => {
    expect(initialDraft({ date: '2026-12-12', endDate: '2026-12-15' }, NOW)).toMatchObject({ start: '2026-12-12', end: '2026-12-15', quick: null });
    expect(initialDraft({ date: '2026-12-12', endDate: '2026-12-10' }, NOW).end).toBeNull();
    expect(initialDraft({ date: '2026-12-12' }, NOW).end).toBeNull();
    expect(initialDraft({}, NOW).quick).toBe('tomorrow');
  });
});
