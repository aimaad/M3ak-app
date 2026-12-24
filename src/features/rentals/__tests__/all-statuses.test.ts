/* eslint-disable import/first -- les « jest.mock » doivent précéder les imports */
jest.mock('@/lib/supabase', () => ({ getSupabase: () => ({}) }));

// Chaque statut affiché d'une location (a_venir, sur_la_route, retour_aujourdhui, en_retard, a_cloturer, terminee, annulee) a un billet complet et les bonnes actions.
import { canCancelRental, canExtendRental, pillOf, rentalToTicketRow } from '../fiche/model';
import { canCancelDeparture } from '../cancel-departure';
import { closureChecklist, closureTarget } from '../dossier/closure';
import { clockOf, kindOf, LOOKS, progressOf, type RentalDisplayStatus } from '../tickets/model';
import { actionOf } from '../tickets/wallet';
import type { Rental } from '../types';

const STATUSES: RentalDisplayStatus[] = ['a_venir', 'sur_la_route', 'retour_aujourdhui', 'en_retard', 'a_cloturer', 'terminee', 'annulee'];
const NOW = Date.parse('2027-03-10T10:00:00Z');

function row(displayStatus: RentalDisplayStatus) {
  const rental = {
    id: 'r1', numero: 'LOC-1', statut: 'en_cours', displayStatus, vehicleId: 'v1', customerId: 'c1', dateDebutPrevue: '2027-03-08T09:00:00Z', dateFinPrevue: '2027-03-12T09:00:00Z',
    dateDepartReel: '2027-03-08T09:00:00Z', dateRetourReel: null, dureeJours: 4, amountsVisible: true,
  } as unknown as Rental;
  return rentalToTicketRow(rental, { customerName: 'Client', customerPhone: '0661000001', vehicleLabel: 'Dacia Logan', plate: '1-A-1' });
}

describe('tous les statuts affichés', () => {
  it.each(STATUSES)('%s : billet, couleurs, compteur et action principale existent', (status) => {
    const r = row(status);
    const kind = kindOf(status);
    expect(LOOKS[kind].accent).toMatch(/^#/);
    expect(clockOf(r, NOW)).toBeTruthy();
    const progress = progressOf(r, NOW);
    expect(progress).toBeGreaterThanOrEqual(0);
    expect(progress).toBeLessThanOrEqual(100);
    const action = actionOf(r, NOW);
    expect(action.href).toContain('/');
    expect(action.labelKey).toBeTruthy();
  });

  it('les 7 statuts donnent 7 familles de billet différentes', () => {
    expect(new Set(STATUSES.map(kindOf)).size).toBe(7);
  });

  it('à clôturer → bouton « Valider la clôture » vers la retenue ; en retard → relance sur la fiche', () => {
    expect(actionOf(row('a_cloturer'), NOW)).toMatchObject({ labelKey: 'validateAndClose', href: '/retour/r1/retenue' });
    expect(actionOf(row('en_retard'), NOW)).toMatchObject({ labelKey: 'callAndRemind', href: '/locations/r1' });
  });

  it('terminée et annulée ouvrent la fiche (dossier / bilan)', () => {
    expect(actionOf(row('terminee'), NOW).href).toBe('/locations/r1');
    expect(actionOf(row('annulee'), NOW).href).toBe('/locations/r1');
  });

  it('pastille de la fiche : une location en attente de confirmation a la sienne', () => {
    expect(pillOf({ statut: 'en_attente_confirmation', displayStatus: 'a_venir' } as Rental)).toBe('pending');
    expect(pillOf({ statut: 'terminee', displayStatus: 'terminee' } as Rental)).toBe('done');
  });
});

describe('qui peut faire quoi, selon le statut stocké', () => {
  const cases: [Rental['statut'], boolean, boolean][] = [
    ['en_attente_confirmation', true, true],
    ['confirmee', true, true],
    ['reservee', true, true],
    ['en_cours', true, false],
    ['terminee', false, false],
    ['annulee', false, false],
  ];
  it.each(cases)('%s : prolonger=%s, annuler la réservation=%s', (statut, extend, cancel) => {
    expect(canExtendRental(statut)).toBe(extend);
    expect(canCancelRental(statut)).toBe(cancel);
  });
  it('annuler un départ : propriétaire seulement, location en cours seulement', () => {
    expect(canCancelDeparture('owner', 'en_cours')).toBe(true);
    expect(canCancelDeparture('manager', 'en_cours')).toBe(false);
    expect(canCancelDeparture('employee', 'en_cours')).toBe(false);
    expect(canCancelDeparture('owner', 'terminee')).toBe(false);
    expect(canCancelDeparture('owner', 'reservee')).toBe(false);
  });
});

describe('clôture du dossier', () => {
  it('chaque combinaison mène au bon endroit', () => {
    expect(closureTarget(closureChecklist({ settlementPending: true, depositHeld: true, balance: 100 }))).toBe('retenue');
    expect(closureTarget(closureChecklist({ settlementPending: false, depositHeld: true, balance: 0 }))).toBe('cloture');
    expect(closureTarget(closureChecklist({ settlementPending: false, depositHeld: false, balance: 100 }))).toBe('paiement');
    expect(closureTarget(closureChecklist({ settlementPending: false, depositHeld: false, balance: 0 }))).toBe('cloture');
  });
});
