import { blockingIssues, documentVerdict } from '../document-check';

const today = new Date('2026-11-29T10:00:00Z');
const end = '2026-12-20T10:00:00Z';
const blocking = (code: string) => [{ code, severity: 'blocking' as const }];

describe('verdict d\'un document pour la location', () => {
  it('valide aujourd\'hui mais expire AVANT la fin de la location : signalé (bloquant si le serveur le dit)', () => {
    expect(documentVerdict({ type: 'permis', expiresAt: '2026-12-05' }, blocking('licence_expires_before_end'), end, today)).toEqual({ kind: 'beforeEnd', blocking: true });
    expect(documentVerdict({ type: 'cin', expiresAt: '2026-12-05' }, [{ code: 'id_expires_before_end', severity: 'warning' }], end, today)).toEqual({ kind: 'beforeEnd', blocking: false });
  });
  it('expire le dernier jour de la location : accepté', () => {
    expect(documentVerdict({ type: 'permis', expiresAt: '2026-12-20' }, [], end, today).kind).toBe('ok');
  });
  it('expiré aujourd\'hui, date inconnue, valide', () => {
    expect(documentVerdict({ type: 'permis', expiresAt: '2026-11-01' }, blocking('licence_expired'), end, today)).toEqual({ kind: 'expired', blocking: true });
    expect(documentVerdict({ type: 'permis', expiresAt: null }, [], end, today).kind).toBe('unknown');
    expect(documentVerdict({ type: 'passeport', expiresAt: '2030-01-01' }, [], end, today)).toEqual({ kind: 'ok', blocking: false });
  });
  it('une anomalie du permis ne rend pas la CIN bloquante', () => {
    expect(documentVerdict({ type: 'cin', expiresAt: '2026-12-05' }, blocking('licence_expires_before_end'), end, today)).toEqual({ kind: 'beforeEnd', blocking: false });
  });
  it('liste des blocages avec la personne concernée', () => {
    const parties = [{ key: 'a', kind: 'client' as const, name: 'Ali', isDriver: true, documents: [], issues: [...blocking('licence_expired'), { code: 'licence_no_file', severity: 'warning' as const }] }];
    expect(blockingIssues({ parties })).toEqual([{ party: 'Ali', code: 'licence_expired' }]);
  });
});
