import { avenantFromRow, avenantStateKey, daysBetween, endFromCalendarDay, extensionErrorKey, maxFreeDays, newEndAfterDays, pendingAvenants, previewFromRpc } from '../model';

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
