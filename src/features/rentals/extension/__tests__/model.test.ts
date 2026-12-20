import { canCancelConflicts, avenantFromRow, avenantStateKey, daysBetween, earliestLateEnd, endFromCalendarDay, extensionErrorKey, isLateAt, lateDuration, maxFreeDays, newEndAfterDays, newEndForDays, pendingAvenants, previewFromRpc } from '../model';

describe('prolongation : dates', () => {
  it('ajoute n jours à la même heure', () => {
    expect(newEndAfterDays('2032-01-14T10:00:00.000Z', 2)).toBe('2032-01-16T10:00:00.000Z');
    expect(newEndAfterDays('2032-01-14T10:00:00.000Z', 7)).toBe('2032-01-21T10:00:00.000Z');
  });
  it('compte les jours entre deux retours', () => {
    expect(daysBetween('2032-01-14T10:00:00.000Z', '2032-01-17T10:00:00.000Z')).toBe(3);
  });
  it('date du calendrier + heure du retour actuel', () => {
    expect(endFromCalendarDay('2032-01-14T10:00:00+00:00', '2032-01-18')).toBe('2032-01-18T10:00:00+00:00');
  });
  it('jours libres avant la réservation suivante', () => {
    expect(maxFreeDays('2032-01-14T10:00:00Z', '2032-01-17T09:00:00Z')).toBe(2);
    expect(maxFreeDays('2032-01-14T10:00:00Z', '2032-01-14T12:00:00Z')).toBe(0);
    expect(maxFreeDays('2032-01-14T10:00:00Z', null)).toBeNull();
  });
});

describe('prolongation : aperçu du serveur', () => {
  it('sans droit sur les montants : aucun prix', () => {
    const p = previewFromRpc({ old_end: 'a', new_end: 'b', extra_days: 2, free: true, amounts_visible: false, extra_total: null, per_day: null });
    expect(p.extraTotal).toBeNull();
    expect(p.amountsVisible).toBe(false);
    expect(p.free).toBe(true);
  });
  it('avec le droit : montants lus tels quels', () => {
    const p = previewFromRpc({ extra_days: 2, free: false, conflict_client: 'Karim', conflict_from: 'x', amounts_visible: true, extra_total: '600.00', per_day: 300 });
    expect(p.extraTotal).toBe(600);
    expect(p.conflictClient).toBe('Karim');
  });
});

describe('avenants', () => {
  const row = { id: '1', rental_id: 'r', numero: 1, ancien_retour: 'a', nouveau_retour: 'b', jours_en_plus: 2, montant_en_plus: null, amounts_visible: false, mode: 'distance', paiement: 'au_retour', statut: 'accord_distance', signed_at: null, agreed_at: 't', created_by_first_name: 'Sara', client_signature_path: null };
  it('lit une ligne de la vue', () => {
    const a = avenantFromRow(row);
    expect(a).toMatchObject({ numero: 1, amount: null, status: 'accord_distance', createdByFirstName: 'Sara' });
  });
  it('à signer au retour tant que le client n\'a pas signé', () => {
    const a = avenantFromRow(row);
    const b = avenantFromRow({ ...row, id: '2', statut: 'signe_au_retour' });
    expect(pendingAvenants([a, b]).map((x) => x.id)).toEqual(['1']);
    expect(avenantStateKey(a)).toBe('remotePending');
    expect(avenantStateKey(b)).toBe('signed');
  });
  it('traduit les erreurs du serveur', () => {
    expect(extensionErrorKey(new Error('extend_conflict'))).toBe('locations.extend.errors.extend_conflict');
    expect(extensionErrorKey({ message: 'xx extension_too_long' })).toBe('locations.extend.errors.extension_too_long');
    expect(extensionErrorKey(new Error('boom'))).toBe('locations.extend.errors.unknown');
  });
});

describe('prolongation d\'une location en retard', () => {
  const end = '2032-01-10T10:00:00.000Z';
  const now = Date.parse('2032-01-13T14:00:00.000Z');
  it('détecte le retard et la durée', () => {
    expect(isLateAt(end, now)).toBe(true);
    expect(isLateAt(end, Date.parse('2032-01-10T09:00:00.000Z'))).toBe(false);
    expect(lateDuration(3 * 1440 + 4 * 60 + 5)).toEqual({ days: 3, hours: 4, minutes: 5 });
  });
  it('première date possible = prochaine heure de retour après maintenant (jamais dans le passé)', () => {
    expect(earliestLateEnd(end, now)).toBe('2032-01-14T10:00:00.000Z');
    expect(Date.parse(earliestLateEnd(end, now))).toBeGreaterThan(now);
  });
  it('n jours à partir d\'aujourd\'hui', () => {
    expect(newEndForDays(end, 1, now)).toBe('2032-01-14T10:00:00.000Z');
    expect(newEndForDays(end, 3, now)).toBe('2032-01-16T10:00:00.000Z');
  });
  it('pas en retard : n jours après l\'ancien retour (comme avant)', () => {
    expect(newEndForDays(end, 2, Date.parse('2032-01-09T10:00:00.000Z'))).toBe('2032-01-12T10:00:00.000Z');
  });
  it('lit le bloc retard du serveur', () => {
    const p = previewFromRpc({ old_end: end, new_end: end, late: { minutes: 4350, days_started: 4, mode: 'daily', tolerance: 60, future_days: 2, fee: 950 } });
    expect(p.late).toEqual({ minutes: 4350, daysStarted: 4, mode: 'daily', tolerance: 60, futureDays: 2, fee: 950 });
    expect(previewFromRpc({ late: null }).late).toBeNull();
  });
});

describe('prolongation : réservations qui gênent', () => {
  const row = (started: boolean) => ({ id: 'x', numero: 'RES-1', client: 'Client Deux', start: '2032-01-17T10:00:00Z', end: '2032-01-19T10:00:00Z', started, has_payment: true });
  it('lit la liste des réservations qui gênent', () => {
    const p = previewFromRpc({ conflicts: [row(false)] });
    expect(p.conflicts).toEqual([{ id: 'x', numero: 'RES-1', client: 'Client Deux', start: '2032-01-17T10:00:00Z', end: '2032-01-19T10:00:00Z', started: false, hasPayment: true }]);
    expect(previewFromRpc({}).conflicts).toEqual([]);
  });
  it('annulation possible seulement si aucune n\'est déjà partie', () => {
    expect(canCancelConflicts(previewFromRpc({ conflicts: [row(false)] }).conflicts)).toBe(true);
    expect(canCancelConflicts(previewFromRpc({ conflicts: [row(false), row(true)] }).conflicts)).toBe(false);
    expect(canCancelConflicts([])).toBe(false);
  });
  it('code d\'erreur « déjà parti » distinct du conflit simple', () => {
    expect(extensionErrorKey(new Error('extend_conflict_started'))).toBe('locations.extend.errors.extend_conflict_started');
    expect(extensionErrorKey(new Error('extend_conflict'))).toBe('locations.extend.errors.extend_conflict');
  });
});
