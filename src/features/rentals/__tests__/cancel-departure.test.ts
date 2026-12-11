jest.mock('@/lib/supabase', () => ({ getSupabase: () => ({}) }));

import { cancelDepartureErrorKey, canCancelDeparture, isMotifValid } from '../cancel-departure';

describe('annuler le départ (erreur)', () => {
  it('seulement le propriétaire, pour une location en cours', () => {
    expect(canCancelDeparture('owner', 'en_cours')).toBe(true);
    expect(canCancelDeparture('manager', 'en_cours')).toBe(false);
    expect(canCancelDeparture('employee', 'en_cours')).toBe(false);
    expect(canCancelDeparture('owner', 'terminee')).toBe(false);
    expect(canCancelDeparture('owner', 'confirmee')).toBe(false);
    expect(canCancelDeparture(null, 'en_cours')).toBe(false);
  });

  it('le motif est obligatoire (3 caractères utiles au moins)', () => {
    expect(isMotifValid('')).toBe(false);
    expect(isMotifValid('  a ')).toBe(false);
    expect(isMotifValid('Parti par erreur')).toBe(true);
  });

  it('traduit les refus du serveur', () => {
    expect(cancelDepartureErrorKey(new Error('departure_cancel_has_payment'))).toBe('locations.fiche.cancelDeparture.errors.departure_cancel_has_payment');
    expect(cancelDepartureErrorKey({ message: 'ERROR: owner_only' })).toBe('locations.fiche.cancelDeparture.errors.owner_only');
    expect(cancelDepartureErrorKey(new Error('boom'))).toBe('locations.fiche.cancelDeparture.errors.unknown');
  });
});
