import { duplicateNameIds, expiringSoonCustomers, formatPhoneGroups, initialsOf, missingIdentity } from '../list-alerts';
import type { Customer } from '../types';

const c = (over: Partial<Customer>): Customer => ({ id: 'x', nomComplet: 'A B', cinOuPasseport: null, documents: [], archivedAt: null, ...over } as unknown as Customer);

describe('alertes de la liste des clients', () => {
  it('même nom sans tenir compte des majuscules et accents, archivés ignorés', () => {
    const ids = duplicateNameIds([c({ id: '1', nomComplet: 'Fouad Bouchnef' }), c({ id: '2', nomComplet: '  fouad  BOUCHNEF ' }), c({ id: '3', nomComplet: 'Imad' }), c({ id: '4', nomComplet: 'Éric Z' }), c({ id: '5', nomComplet: 'eric z', archivedAt: '2026-01-01' })]);
    expect([...ids].sort()).toEqual(['1', '2']);
  });
  it('pièce d\u2019identité manquante : ni CIN ni passeport (champ ou document)', () => {
    expect(missingIdentity(c({}))).toBe(true);
    expect(missingIdentity(c({ cinOuPasseport: 'Z188822' }))).toBe(false);
    expect(missingIdentity(c({ documents: [{ type: 'passeport' }] as never }))).toBe(false);
    expect(missingIdentity(c({ documents: [{ type: 'permis' }] as never }))).toBe(true);
  });
  it('téléphone groupé par paires', () => {
    expect(formatPhoneGroups('+212612345678')).toBe('+212 6 12 34 56 78');
    expect(formatPhoneGroups('0612345678')).toBe('0 6 12 34 56 78');
    expect(formatPhoneGroups('')).toBe('');
  });
  it('initiales', () => { expect(initialsOf('fouad bouchnef')).toBe('FB'); });
  it('documents bientôt expirés (30 jours), clients archivés exclus', () => {
    const now = new Date('2027-03-01T00:00:00Z');
    const soon = c({ id: 's', documents: [{ expiresAt: '2027-03-20' }] as never });
    const later = c({ id: 'l', documents: [{ expiresAt: '2027-09-01' }] as never });
    const arch = c({ id: 'a', archivedAt: '2027-01-01', documents: [{ expiresAt: '2027-03-05' }] as never });
    expect(expiringSoonCustomers([soon, later, arch], 30, now).map((x) => x.id)).toEqual(['s']);
  });
});
