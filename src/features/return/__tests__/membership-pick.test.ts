import { pickMembership, timingSafeEqualStrings } from '../../../../supabase/functions/_shared/membership-pick';

const A = 'aaaaaaaa-0000-0000-0000-000000000001';
const B = 'bbbbbbbb-0000-0000-0000-000000000002';

describe('agence de l\'appel (jamais « la première »)', () => {
  it('une seule agence, sans précision : acceptée (ancienne version de l\'app)', () => {
    expect(pickMembership([{ agency_id: A, role: 'owner' }], null)).toEqual({ ok: true, membership: { agency_id: A, role: 'owner' } });
  });
  it('plusieurs agences : l\'agence envoyée par l\'app est choisie, et son rôle à elle', () => {
    const rows = [{ agency_id: A, role: 'owner' }, { agency_id: B, role: 'employee' }];
    expect(pickMembership(rows, B)).toEqual({ ok: true, membership: { agency_id: B, role: 'employee' } });
    expect(pickMembership(rows, B.toUpperCase())).toMatchObject({ ok: true });
  });
  it('plusieurs agences sans précision : refus (on ne prend jamais la première)', () => {
    expect(pickMembership([{ agency_id: A, role: 'owner' }, { agency_id: B, role: 'employee' }], null)).toEqual({ ok: false, error: 'agency_required' });
  });
  it('une agence dont on n\'est pas membre, ou un identifiant invalide : refus', () => {
    expect(pickMembership([{ agency_id: A, role: 'owner' }], B)).toEqual({ ok: false, error: 'not_member' });
    expect(pickMembership([{ agency_id: A, role: 'owner' }], 'pas-un-uuid')).toEqual({ ok: false, error: 'not_member' });
    expect(pickMembership([], null)).toEqual({ ok: false, error: 'not_member' });
  });
});

describe('comparaison de secrets', () => {
  it('égal seulement si identique, quelles que soient les longueurs', () => {
    expect(timingSafeEqualStrings('secret-123', 'secret-123')).toBe(true);
    expect(timingSafeEqualStrings('secret-123', 'secret-124')).toBe(false);
    expect(timingSafeEqualStrings('secret', 'secret-123')).toBe(false);
    expect(timingSafeEqualStrings('', 'x')).toBe(false);
    expect(timingSafeEqualStrings(null, 'x')).toBe(false);
    expect(timingSafeEqualStrings('x', undefined)).toBe(false);
  });
});
