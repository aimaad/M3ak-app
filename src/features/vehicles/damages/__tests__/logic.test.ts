import { damageCounts, damageFromRow, matchesFilter, pageOf, paymentState, repairState, sortDamages, type DamageRow } from '../logic';

const row = (over: Partial<DamageRow> = {}): DamageRow => ({
  id: 'd1', zone: 'door_left', type: 'scratch', gravite: 'leger', source: 'inspection', attribution: 'location', statut: 'actif',
  detectedAt: '2026-03-10T10:00:00Z', detectedVia: 'retour', rentalId: 'r1', rentalNumber: 'LOC-1', customer: 'Karim B.',
  beforePhotoId: null, afterPhotoId: 'p1', paidByRenter: false, paidAt: null, paidNote: null, repairedAt: null, repairNote: null, ...over,
});

describe('historique des dommages d\'une voiture', () => {
  it('payé / non payé seulement quand un locataire est responsable', () => {
    expect(paymentState(row())).toBe('unpaid');
    expect(paymentState(row({ paidByRenter: true }))).toBe('paid');
    expect(paymentState(row({ attribution: 'agence' }))).toBe('na');
    expect(paymentState(row({ attribution: 'incertaine', paidByRenter: true }))).toBe('na');
  });

  it('réparé ou à réparer', () => {
    expect(repairState(row())).toBe('todo');
    expect(repairState(row({ statut: 'repare' }))).toBe('repaired');
  });

  it('filtres et compteurs', () => {
    const rows = [row({ id: 'a' }), row({ id: 'b', paidByRenter: true }), row({ id: 'c', statut: 'repare' }), row({ id: 'd', attribution: 'agence' })];
    expect(damageCounts(rows)).toEqual({ all: 4, todo: 3, repaired: 1, unpaid: 2 });
    expect(rows.filter((r) => matchesFilter(r, 'unpaid')).map((r) => r.id)).toEqual(['a', 'c']);
  });

  it('le plus récent d\'abord, sans date à la fin', () => {
    const sorted = sortDamages([row({ id: 'old', detectedAt: '2026-01-01T00:00:00Z' }), row({ id: 'none', detectedAt: null }), row({ id: 'new', detectedAt: '2026-05-01T00:00:00Z' })]);
    expect(sorted.map((r) => r.id)).toEqual(['new', 'old', 'none']);
  });

  it('pagination', () => {
    const items = Array.from({ length: 13 }, (_, i) => i);
    expect(pageOf(items, 1)).toMatchObject({ pageCount: 3, page: 1, items: [0, 1, 2, 3, 4, 5] });
    expect(pageOf(items, 3).items).toEqual([12]);
    expect(pageOf(items, 9).page).toBe(3);
    expect(pageOf([], 1)).toMatchObject({ pageCount: 1, items: [] });
  });

  it('lit une ligne de la base, avec ou sans les colonnes payé / réparé', () => {
    const base = {
      id: 'x', zone: 'hood', type: 'dent', gravite: 'grave', source: 'manuel', attribution: 'location', statut: 'repare', created_at: '2026-02-01T00:00:00Z',
      attributed_rental_id: 'r9', before_photo_id: 'b', after_photo_id: 'a',
      first_seen: { date_inspection: '2026-02-03T08:00:00Z', type: 'retour' }, rental: { numero: 'LOC-9', customer: { nom_complet: 'Sara' } },
    };
    expect(damageFromRow(base)).toMatchObject({ detectedAt: '2026-02-03T08:00:00Z', detectedVia: 'retour', rentalNumber: 'LOC-9', customer: 'Sara', paidByRenter: false, statut: 'repare' });
    expect(damageFromRow({ ...base, first_seen: [{ date_inspection: '2026-02-04T00:00:00Z', type: 'depart' }], paid_by_renter: true, paid_at: '2026-02-10T00:00:00Z', repaired_at: '2026-02-12T00:00:00Z' }))
      .toMatchObject({ detectedAt: '2026-02-04T00:00:00Z', paidByRenter: true, paidAt: '2026-02-10T00:00:00Z', repairedAt: '2026-02-12T00:00:00Z' });
    expect(damageFromRow({ id: 'y', attribution: 'n/importe' }).attribution).toBe('incertaine');
  });
});
