import { buildPriorities, priorityHref, visiblePriorities } from '../priorities';

const base = {
  showMoney: true,
  lateReturns: 0,
  conflicts: { count: 0, firstRentalId: null },
  unpaid: { count: 0, total: 0 },
  expiredDocuments: 0,
  overdueMaintenance: 0,
  stoppedVehicles: 0,
};

describe('priorités de l’accueil', () => {
  it('« prix à revoir » (départ avancé) apparaît avant les impayés et ouvre la location', () => {
    const list = buildPriorities({ ...base, unpaid: { count: 2, total: 100 }, priceReviews: { count: 1, firstRentalId: 'r5' } });
    expect(list.map((p) => p.kind)).toEqual(['priceReview', 'unpaid']);
    expect(priorityHref(list[0])).toBe('/locations/r5');
  });

  it('aucun « prix à revoir » si la liste est vide (employé sans droit : le serveur ne renvoie rien)', () => {
    expect(buildPriorities({ ...base, priceReviews: { count: 0, firstRentalId: null } })).toEqual([]);
  });

  it('« document à refaire » ouvre les Documents de la location ; rien si aucun échec', () => {
    const list = buildPriorities({ ...base, documentFailures: { count: 2, firstRentalId: 'r9' } });
    expect(list.map((p) => p.kind)).toEqual(['redoDocument']);
    expect(priorityHref(list[0])).toBe('/locations/r9/documents');
    expect(buildPriorities({ ...base, documentFailures: { count: 0, firstRentalId: null } })).toEqual([]);
  });

  it('rien d’anormal : aucune priorité', () => {
    expect(buildPriorities(base)).toEqual([]);
  });

  it('ordre : retards > impayés > documents > entretiens > véhicules à l’arrêt', () => {
    const list = buildPriorities({
      showMoney: true,
      lateReturns: 2,
      conflicts: { count: 1, firstRentalId: 'r9' },
      unpaid: { count: 8, total: 30500 },
      expiredDocuments: 1,
      overdueMaintenance: 3,
      stoppedVehicles: 2,
    });
    expect(list.map((p) => p.kind)).toEqual(['late', 'conflict', 'unpaid', 'documents', 'maintenance', 'stopped']);
    expect(list[1]).toEqual({ kind: 'conflict', count: 1, rentalId: 'r9' });
    expect(list[2]).toEqual({ kind: 'unpaid', count: 8, amount: 30500 });
  });

  it('la carte trésorerie est réservée au propriétaire', () => {
    const list = buildPriorities({ ...base, showMoney: false, unpaid: { count: 4, total: 900 }, lateReturns: 1 });
    expect(list.map((p) => p.kind)).toEqual(['late']);
  });

  it('3 cartes au maximum, le compteur garde le total', () => {
    const list = buildPriorities({ ...base, lateReturns: 1, unpaid: { count: 1, total: 10 }, expiredDocuments: 1, overdueMaintenance: 1, stoppedVehicles: 1 });
    const { cards, total } = visiblePriorities(list);
    expect(cards).toHaveLength(3);
    expect(cards.map((p) => p.kind)).toEqual(['late', 'unpaid', 'documents']);
    expect(total).toBe(5);
  });

  it('un conflit ouvre la réservation menacée', () => {
    expect(priorityHref({ kind: 'conflict', count: 2, rentalId: 'r9' })).toBe('/locations/r9');
    expect(priorityHref({ kind: 'late', count: 1 })).toBe('/accueil/retards');
  });

  it('véhicules « À régulariser » : après les retards et conflits, avant les impayés ; avec le nombre de véhicules', () => {
    const list = buildPriorities({ ...base, lateReturns: 1, conflicts: { count: 1, firstRentalId: 'r9' }, unpaid: { count: 2, total: 10 }, toRegularize: 3 });
    expect(list.map((p) => p.kind)).toEqual(['late', 'conflict', 'regularize', 'unpaid']);
    expect(list[2]).toEqual({ kind: 'regularize', count: 3 });
  });
  it('aucun véhicule à régulariser (ou valeur absente) : pas de carte', () => {
    expect(buildPriorities({ ...base, toRegularize: 0 })).toEqual([]);
    expect(buildPriorities(base)).toEqual([]);
  });
  it('la carte ouvre Ma Flotte filtrée sur les véhicules à régulariser', () => {
    expect(priorityHref({ kind: 'regularize', count: 3 })).toBe('/flotte?regulariser=1');
  });
});
