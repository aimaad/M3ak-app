import type { HistoryEvent } from '../model';
import { authorNear, canCancelRental, canExtendRental, dayStrip, displayStatusOf, fuelLabel, historyEvents, paidPercent, paymentState, pillOf, withAuthors } from '../model';

describe('fiche : statut', () => {
  it('prend le statut du serveur, sinon déduit du statut stocké', () => {
    expect(displayStatusOf({ statut: 'en_cours', displayStatus: 'en_retard' })).toBe('en_retard');
    expect(displayStatusOf({ statut: 'en_cours' })).toBe('sur_la_route');
    expect(displayStatusOf({ statut: 'confirmee' })).toBe('a_venir');
    expect(displayStatusOf({ statut: 'terminee' })).toBe('terminee');
  });
  it('« en attente » a sa propre pastille', () => {
    expect(pillOf({ statut: 'en_attente_confirmation' })).toBe('pending');
    expect(pillOf({ statut: 'en_cours', displayStatus: 'retour_aujourdhui' })).toBe('today');
  });
});

describe('fiche : frise des jours', () => {
  it('7 jours, jour 3 : 2 passés, 1 courant, 4 à venir', () => {
    expect(dayStrip(7, 3)).toEqual(['past', 'past', 'today', 'future', 'future', 'future', 'future']);
  });
  it('avant le départ : tout est à venir ; plafonnée à 14', () => {
    expect(dayStrip(3, null)).toEqual(['future', 'future', 'future']);
    expect(dayStrip(40, 1)).toHaveLength(14);
  });
});

describe('fiche : historique', () => {
  const base = { createdAt: '2026-12-02T10:30:00Z', contractSignedAt: null, inspectionAt: null, inspectionPhotos: null, departedAt: null, kmDepart: null, returnedAt: null, closedAt: null, payments: [], cancelledAt: null };
  it('du plus récent au plus ancien, sans ligne pour une date absente', () => {
    const events = historyEvents({ ...base, contractSignedAt: '2026-12-07T19:44:00Z', departedAt: '2026-12-08T08:12:00Z', kmDepart: 48210, payments: [{ at: '2026-12-08T08:14:00Z', amount: 1000 }] });
    expect(events.map((e) => e.key)).toEqual(['payment', 'departed', 'contractSigned', 'created']);
    expect(events[1].params.km).toBe(48210);
  });
  it('un paiement dont le montant est masqué n\'expose pas le montant', () => {
    const events = historyEvents({ ...base, payments: [{ at: '2026-12-08T08:14:00Z', amount: null }] });
    expect(events[0].key).toBe('paymentHidden');
    expect(events[0].params.amount).toBe(0);
  });
  it('ignore une date illisible', () => {
    expect(historyEvents({ ...base, returnedAt: 'n/a' }).map((e) => e.key)).toEqual(['created']);
  });
});

describe('fiche : paiement et carburant', () => {
  it('barre et état', () => {
    expect(paidPercent(1000, 1600)).toBe(63);
    expect(paidPercent(2000, 1600)).toBe(100);
    expect(paidPercent(0, 0)).toBe(0);
    expect(paymentState(1000, 1600)).toBe('due');
    expect(paymentState(1600, 1600)).toBe('paid');
    expect(paymentState(0, 0)).toBe('none');
  });
  it('carburant en huitièmes', () => {
    expect(fuelLabel(6, null)).toBe('6/8');
    expect(fuelLabel(null, 75)).toBe('6/8');
    expect(fuelLabel(null, null)).toBeNull();
  });
  it('prolonger / annuler selon le statut', () => {
    expect(canExtendRental('en_cours')).toBe(true);
    expect(canExtendRental('terminee')).toBe(false);
    expect(canCancelRental('confirmee')).toBe(true);
    expect(canCancelRental('en_cours')).toBe(false);
  });
});

describe('withAuthors', () => {
  const base: HistoryEvent[] = [
    { key: 'created', at: '2032-01-01T10:00:00Z', params: {} },
    { key: 'payment', at: '2032-01-01T10:05:00Z', params: { amount: 200 } },
    { key: 'payment', at: '2032-01-02T09:00:00Z', params: { amount: 100 } },
    { key: 'contractSigned', at: '2020-01-01T09:00:00Z', params: {} },
  ];
  const authors = [
    { action: 'rental_created', at: '2032-01-01T10:00:01Z', firstName: 'Sara' },
    { action: 'payment_recorded', at: '2032-01-01T10:05:02Z', firstName: 'Karim' },
    { action: 'payment_recorded', at: '2032-01-02T09:00:03Z', firstName: 'Sara' },
    { action: 'rental_start_advanced', at: '2032-01-03T08:00:00Z', firstName: 'Karim' },
  ];
  it('attache le prénom le plus proche, sans réutiliser une ligne', () => {
    const out = withAuthors(base, authors);
    expect(out.filter((e) => e.key === 'payment').map((e) => e.by).sort()).toEqual(['Karim', 'Sara']);
    expect(out.find((e) => e.key === 'created')?.by).toBe('Sara');
  });
  it('ancien événement sans ligne de journal : aucun auteur', () => {
    expect(withAuthors(base, authors).find((e) => e.key === 'contractSigned')?.by).toBeUndefined();
  });
  it('ajoute les événements qui n\'existent que dans le journal, du plus récent au plus ancien', () => {
    const out = withAuthors(base, authors);
    expect(out[0]).toMatchObject({ key: 'startAdvanced', by: 'Karim' });
  });
});

describe('authorNear', () => {
  const authors = [{ action: 'payment_recorded', at: '2032-01-01T10:05:00Z', firstName: 'Sara' }, { action: 'payment_recorded', at: '2032-01-03T10:00:00Z', firstName: 'Karim' }];
  it('trouve le prénom du paiement le plus proche', () => {
    expect(authorNear(authors, 'payment_recorded', '2032-01-03T10:00:30Z')).toBe('Karim');
  });
  it('rien si aucune ligne proche', () => {
    expect(authorNear(authors, 'payment_recorded', '2032-01-02T10:00:00Z')).toBeNull();
  });
});
