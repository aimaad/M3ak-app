import { actionOf, clockOf, contractToSign, dayOfRental, formatCountdown, kindOf, pageCountOf, pageNumbers, progressOf, rangeOf, rowFromRpc, type TicketRow } from '../model';

const base: TicketRow = {
  id: 'r1', numero: 'RES-1', displayStatus: 'sur_la_route', customerName: 'A', customerPhone: '+212600000000', vehicleLabel: 'Dacia Logan', plate: '8921-ب-14',
  start: '2026-12-08T09:00:00Z', end: '2026-12-14T18:00:00Z', departedAt: '2026-12-08T09:00:00Z', returnedAt: null, days: 7, contractStatus: 'signe',
  depositStatus: null, caution: null, retained: null, amountsVisible: false,
  vehicleId: 'v1', photoPath: null, paymentStatus: null, balanceDue: null, advance: null, closureReason: null, retentionProposed: null, cancelledAt: null, cancelReason: null, cancelledBy: null,
};
const at = (iso: string) => Date.parse(iso);

describe('billets : statut → type', () => {
  it('chaque statut affiché a un type', () => {
    expect(['en_retard', 'retour_aujourdhui', 'sur_la_route', 'a_cloturer', 'a_venir', 'terminee', 'annulee'].map((s) => kindOf(s as never))).toEqual(['late', 'today', 'run', 'close', 'next', 'done', 'cancelled']);
  });
});

describe('compte à rebours', () => {
  it('à rebours jusqu\'au retour (sur la route et aujourd\'hui)', () => {
    expect(clockOf(base, at('2026-12-10T12:00:00Z'))).toEqual({ mode: 'down', seconds: 4 * 86400 + 6 * 3600 });
  });
  it('un retard compte « depuis » la fin prévue', () => {
    expect(clockOf({ ...base, displayStatus: 'en_retard' }, at('2026-12-14T20:30:00Z'))).toEqual({ mode: 'up', seconds: 2.5 * 3600 });
  });
  it('un départ à venir compte jusqu\'au début', () => {
    expect(clockOf({ ...base, displayStatus: 'a_venir', start: '2026-12-24T09:00:00Z' }, at('2026-12-23T09:00:00Z'))).toEqual({ mode: 'down', seconds: 86400 });
  });
  it('jamais négatif', () => {
    expect(clockOf(base, at('2027-01-01T00:00:00Z'))).toEqual({ mode: 'down', seconds: 0 });
  });
  it('à clôturer : texte ; terminée : retenue / sans retenue / dossier clôturé sans montant', () => {
    expect(clockOf({ ...base, displayStatus: 'a_cloturer' }, 0)).toEqual({ mode: 'text', key: 'toValidate' });
    expect(clockOf({ ...base, displayStatus: 'terminee', depositStatus: 'restituee' }, 0)).toEqual({ mode: 'text', key: 'noRetention' });
    expect(clockOf({ ...base, displayStatus: 'terminee', depositStatus: 'partiellement_retenue' }, 0)).toEqual({ mode: 'text', key: 'retention' });
    expect(clockOf({ ...base, displayStatus: 'terminee', depositStatus: null }, 0)).toEqual({ mode: 'text', key: 'closedFile' });
  });
  it('formate avec les jours seulement s\'il y en a', () => {
    expect(formatCountdown(9540)).toBe('02:39:00');
    expect(formatCountdown(355140)).toBe('4 j 02:39:00');
    expect(formatCountdown(-5)).toBe('00:00:00');
  });
});

describe('avancement et jour', () => {
  it('la barre suit le temps écoulé', () => {
    expect(progressOf(base, at('2026-12-11T13:30:00Z'))).toBe(50);
    expect(progressOf({ ...base, displayStatus: 'en_retard' }, 0)).toBe(100);
    expect(progressOf({ ...base, displayStatus: 'a_venir' }, 0)).toBe(0);
  });
  it('jour 3 sur 7', () => {
    expect(dayOfRental(base, at('2026-12-10T12:00:00Z'))).toEqual({ day: 3, total: 7 });
    expect(dayOfRental(base, at('2027-02-01T00:00:00Z'))).toEqual({ day: 7, total: 7 });
  });
});

describe('bouton principal', () => {
  it('un par statut', () => {
    expect(actionOf({ ...base, displayStatus: 'en_retard' })).toEqual({ labelKey: 'callAndRemind', href: '/locations/r1', call: true });
    expect(actionOf({ ...base, displayStatus: 'en_retard', customerPhone: null }).call).toBe(false);
    expect(actionOf({ ...base, displayStatus: 'retour_aujourdhui' }).href).toBe('/retour/r1/etat');
    expect(actionOf(base).labelKey).toBe('openTicket');
    expect(actionOf({ ...base, displayStatus: 'a_cloturer' })).toMatchObject({ labelKey: 'validateAndClose', href: '/retour/r1/retenue' });
    expect(actionOf({ ...base, displayStatus: 'a_venir' })).toMatchObject({ labelKey: 'prepareDeparture', href: '/depart/r1/documents' });
    expect(actionOf({ ...base, displayStatus: 'terminee' }).labelKey).toBe('viewFile');
  });
});

describe('pagination', () => {
  it('numéros de page', () => {
    expect(pageNumbers(1, 3)).toEqual([1, 2, 3]);
    expect(pageNumbers(1, 9)).toEqual([1, 2, 3, 4, '…', 9]);
    expect(pageNumbers(9, 9)).toEqual([1, '…', 6, 7, 8, 9]);
    expect(pageNumbers(5, 9)).toEqual([1, '…', 5, '…', 9]);
  });
  it('compte des pages et bornes « 11 à 20 sur 48 »', () => {
    expect(pageCountOf(48)).toBe(5);
    expect(pageCountOf(0)).toBe(1);
    expect(rangeOf(2, 48)).toEqual({ from: 11, to: 20 });
    expect(rangeOf(5, 48)).toEqual({ from: 41, to: 48 });
    expect(rangeOf(1, 0)).toEqual({ from: 0, to: 0 });
  });
});

describe('lecture de la ligne serveur', () => {
  it('convertit et garde les montants masqués à null', () => {
    const row = rowFromRpc({ id: 'x', numero: 'N', display_status: 'terminee', customer_name: 'C', customer_phone: null, vehicle_label: 'V', plate: 'P', date_debut_prevue: 'a', date_fin_prevue: 'b', date_depart_reel: null, date_retour_reel: null, duree_jours: 2, contract_status: null, deposit_status: 'restituee', caution_montant: null, montant_retenu: null, amounts_visible: false });
    expect(row).toMatchObject({ id: 'x', displayStatus: 'terminee', caution: null, retained: null, amountsVisible: false, days: 2 });
    expect(contractToSign(row)).toBe(true);
    expect(contractToSign({ ...row, contractStatus: 'signe' })).toBe(false);
  });
});
