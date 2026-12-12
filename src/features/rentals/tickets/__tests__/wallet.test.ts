import { EMPTY_COUNTS, type TicketRow } from '../model';
import { actionOf, chipsOf, daysUntil, hms, keyInfo, lateLabel, needsSecondTick, pickTile, pilesOf, ringOf, tileOfFocus } from '../wallet';

const base: TicketRow = {
  id: 'r1', numero: 'RES-2026-00001', displayStatus: 'sur_la_route', customerName: 'Sara', customerPhone: '+212600000000', vehicleId: 'v1', photoPath: null,
  vehicleLabel: 'Dacia Sandero', plate: '8921 | ب | 14', start: '2026-12-08T09:00:00', end: '2026-12-14T18:00:00', departedAt: '2026-12-08T09:00:00', returnedAt: null, days: 7,
  contractStatus: 'signe', depositStatus: 'bloquee', caution: 2000, retained: null, amountsVisible: true, paymentStatus: 'en_attente', balanceDue: 600, advance: null, closureReason: null, retentionProposed: null, cancelledAt: null, cancelReason: null, cancelledBy: null,
};
const at = (s: string) => new Date(s).getTime();
const hidden = (r: TicketRow): TicketRow => ({ ...r, amountsVisible: false, caution: null, retained: null, balanceDue: null, advance: null, retentionProposed: null });

describe('filtres : tuiles et piles', () => {
  it('« Toutes » montre les 4 piles dans l\'ordre', () => {
    expect(pilesOf('toutes').map((p) => p.id)).toEqual(['traiter', 'route', 'venir', 'termine']);
  });
  it('chaque tuile ne montre que sa pile ; retard et à clôturer partagent la pile À TRAITER', () => {
    expect(pilesOf('retard')).toEqual([{ id: 'traiter', filter: 'retard' }]);
    expect(pilesOf('cloturer')).toEqual([{ id: 'traiter', filter: 'cloturer' }]);
    expect(pilesOf('route')).toEqual([{ id: 'route', filter: 'route' }]);
  });
  it('activer, désactiver (retour à « Toutes »), et « Toutes » reste « Toutes »', () => {
    expect(pickTile('toutes', 'retard')).toBe('retard');
    expect(pickTile('retard', 'retard')).toBe('toutes');
    expect(pickTile('retard', 'route')).toBe('route');
    expect(pickTile('toutes', 'toutes')).toBe('toutes');
  });
  it('venir de l\'accueil : la bonne tuile est active', () => {
    expect(tileOfFocus('departures')).toBe('venir');
    expect(tileOfFocus('returns')).toBe('route');
    expect(tileOfFocus('active')).toBe('route');
    expect(tileOfFocus('pending')).toBe('venir');
    expect(tileOfFocus(null)).toBe('toutes');
  });
  it('compteurs vides sans données', () => {
    expect(EMPTY_COUNTS.toutes).toBe(0);
  });
});

describe('information clé et libellé selon le statut', () => {
  it('retard : jours entiers, sinon heures, sinon minutes', () => {
    const late = { ...base, displayStatus: 'en_retard' as const, end: '2026-10-14T16:00:00' };
    expect(keyInfo(late, at('2026-12-11T23:00:00'))).toEqual({ mode: 'text', big: '58 j', small: 'late' });
    expect(lateLabel('2026-12-11T18:00:00', at('2026-12-11T23:00:00'))).toBe('5 h');
    expect(lateLabel('2026-12-11T22:40:00', at('2026-12-11T23:00:00'))).toBe('20 min');
  });
  it('à clôturer : ce qui bloque (retenue, caution, paiement)', () => {
    const c = { ...base, displayStatus: 'a_cloturer' as const };
    expect(keyInfo({ ...c, closureReason: 'retenue' }, 0)).toEqual({ mode: 'key', bigKey: 'retention', small: 'toValidate' });
    expect(keyInfo({ ...c, closureReason: 'caution' }, 0)).toEqual({ mode: 'key', bigKey: 'deposit', small: 'toReturn' });
    expect(keyInfo({ ...c, closureReason: 'paiement' }, 0)).toEqual({ mode: 'key', bigKey: 'payment', small: 'toCollect' });
  });
  it('sur la route : compte à rebours sous 24 h, sinon jours restants', () => {
    expect(keyInfo(base, at('2026-12-14T17:00:00'))).toEqual({ mode: 'countdown', seconds: 3600, small: 'beforeReturn' });
    expect(keyInfo(base, at('2026-12-11T18:00:00'))).toEqual({ mode: 'text', big: '3 j', small: 'remaining' });
  });
  it('à venir : J-N et état du contrat', () => {
    const next = { ...base, displayStatus: 'a_venir' as const, start: '2026-12-13T08:00:00', contractStatus: 'pret_a_signer' };
    expect(keyInfo(next, at('2026-12-11T23:24:00'))).toEqual({ mode: 'text', big: 'J-2', small: 'contractToSign' });
    expect(keyInfo({ ...next, contractStatus: 'signe' }, at('2026-12-11T23:24:00'))).toEqual({ mode: 'text', big: 'J-2', small: 'contractSigned' });
    expect(daysUntil('2026-12-11T23:59:00', at('2026-12-11T00:01:00'))).toBe(0);
  });
  it('terminée : ✓ sans retenue, montant retenu seulement avec le droit, sinon « retenue appliquée »', () => {
    const done = { ...base, displayStatus: 'terminee' as const };
    expect(keyInfo({ ...done, depositStatus: 'restituee' }, 0)).toEqual({ mode: 'text', big: '✓', small: 'noRetention' });
    expect(keyInfo({ ...done, depositStatus: 'partiellement_retenue', retained: 300 }, 0)).toEqual({ mode: 'text', big: '300', small: 'madRetained' });
    expect(keyInfo(hidden({ ...done, depositStatus: 'partiellement_retenue' }), 0)).toEqual({ mode: 'text', big: '✓', small: 'retentionApplied' });
  });
  it('formate HH:MM:SS', () => {
    expect(hms(35 * 60 + 59)).toBe('00:35:59');
    expect(hms(-3)).toBe('00:00:00');
  });
  it('une seule horloge à la seconde : seulement retard et retour sous 24 h', () => {
    expect(needsSecondTick({ ...base, displayStatus: 'en_retard' }, 0)).toBe(true);
    expect(needsSecondTick(base, at('2026-12-14T17:00:00'))).toBe(true);
    expect(needsSecondTick(base, at('2026-12-10T17:00:00'))).toBe(false);
    expect(needsSecondTick({ ...base, displayStatus: 'a_venir' }, 0)).toBe(false);
  });
});

describe('anneau de statut', () => {
  it('un type d\'anneau par statut', () => {
    expect(ringOf({ ...base, displayStatus: 'en_retard' }, 0).style).toBe('solid');
    expect(ringOf({ ...base, displayStatus: 'a_cloturer' }, 0)).toMatchObject({ style: 'full', glyph: '✓' });
    expect(ringOf({ ...base, displayStatus: 'a_venir' }, 0).style).toBe('empty');
    expect(ringOf({ ...base, displayStatus: 'terminee' }, 0).style).toBe('full');
    const run = ringOf(base, at('2026-12-11T13:30:00'));
    expect(run.style).toBe('progress');
    expect(run.ratio).toBeGreaterThan(0.4);
    expect(run.ratio).toBeLessThan(0.6);
  });
});

describe('pastilles : montants selon le droit', () => {
  it('avec le droit : reste à payer et caution en chiffres', () => {
    expect(chipsOf(base)).toEqual([{ key: 'contractSigned' }, { key: 'balance', params: { amount: 600 } }, { key: 'depositBlocked', params: { amount: 2000 } }]);
  });
  it('sans le droit : aucun chiffre', () => {
    const chips = chipsOf(hidden(base));
    expect(chips).toEqual([{ key: 'contractSigned' }, { key: 'balanceHidden' }, { key: 'depositBlockedHidden' }]);
    expect(JSON.stringify(chips)).not.toMatch(/\d{3}/);
  });
  it('payé : « Payé »', () => {
    expect(chipsOf({ ...base, paymentStatus: 'paye', balanceDue: 0 })[1]).toEqual({ key: 'paid' });
  });
  it('à venir : acompte seulement avec le droit', () => {
    const next = { ...base, displayStatus: 'a_venir' as const, advance: 300 };
    expect(chipsOf(next)).toContainEqual({ key: 'advance', params: { amount: 300 } });
    expect(chipsOf(hidden(next)).some((c) => c.key === 'advance')).toBe(false);
  });
  it('à clôturer : retenue proposée avec le droit, « à valider » sans', () => {
    const c = { ...base, displayStatus: 'a_cloturer' as const, closureReason: 'retenue' as const, retentionProposed: 650 };
    expect(chipsOf(c)[0]).toEqual({ key: 'retentionProposed', params: { amount: 650 } });
    expect(chipsOf(hidden(c))[0]).toEqual({ key: 'retentionToValidate' });
  });
  it('terminée : date de clôture, caution rendue', () => {
    const d = { ...base, displayStatus: 'terminee' as const, depositStatus: 'restituee', returnedAt: '2026-12-05T17:00:00' };
    expect(chipsOf(d)).toEqual([{ key: 'closedOn', params: { at: '2026-12-05T17:00:00' } }, { key: 'depositReturned' }]);
  });
  it('3 pastilles au plus', () => {
    expect(chipsOf(base).length).toBeLessThanOrEqual(3);
  });
});

describe('bouton principal', () => {
  it('selon le statut', () => {
    expect(actionOf({ ...base, displayStatus: 'en_retard' }, 0)).toMatchObject({ labelKey: 'callAndRemind', call: true });
    expect(actionOf({ ...base, displayStatus: 'en_retard', customerPhone: null }, 0).call).toBe(false);
    expect(actionOf({ ...base, displayStatus: 'a_cloturer' }, 0)).toMatchObject({ labelKey: 'validateAndClose', href: '/retour/r1/retenue' });
    expect(actionOf(base, at('2026-12-14T17:00:00'))).toMatchObject({ labelKey: 'prepareReturn', href: '/retour/r1/etat' });
    expect(actionOf(base, at('2026-12-10T10:00:00'))).toMatchObject({ labelKey: 'openTicket', href: '/locations/r1' });
    expect(actionOf({ ...base, displayStatus: 'terminee' }, 0)).toMatchObject({ labelKey: 'viewFile', href: '/locations/r1' });
  });
  it('à venir : le contrat s\'il n\'est pas signé, sinon l\'inspection de départ', () => {
    const next = { ...base, displayStatus: 'a_venir' as const };
    expect(actionOf({ ...next, contractStatus: 'pret_a_signer' }, 0).href).toBe('/depart/r1/documents');
    expect(actionOf({ ...next, contractStatus: 'signe' }, 0).href).toBe('/locations/r1/inspection-depart');
  });
});
