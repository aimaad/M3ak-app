import { formatDay, formatLocalStamp, localDayKey, wrongDepartureDay } from '../day';

// Casablanca est à UTC+1 toute l'année depuis 2018 (sauf Ramadan : UTC+0) : on teste donc à midi pour éviter les cas limites.
describe('wrongDepartureDay', () => {
  const now = new Date('2026-12-10T12:00:00Z');
  it('est nul le jour prévu', () => {
    expect(wrongDepartureDay({ statut: 'confirmee', dateDebutPrevue: '2026-12-10T09:00:00Z' }, now)).toBeNull();
  });
  it('renvoie le jour prévu quand ce n\'est pas aujourd\'hui (futur ou passé)', () => {
    expect(wrongDepartureDay({ statut: 'confirmee', dateDebutPrevue: '2026-12-12T09:00:00Z' }, now)).toBe('2026-12-12');
    expect(wrongDepartureDay({ statut: 'reservee', dateDebutPrevue: '2026-12-08T09:00:00Z' }, now)).toBe('2026-12-08');
  });
  it('ne concerne que les locations à démarrer', () => {
    expect(wrongDepartureDay({ statut: 'en_cours', dateDebutPrevue: '2026-12-01T09:00:00Z' }, now)).toBeNull();
    expect(wrongDepartureDay(null, now)).toBeNull();
  });
  it('formate', () => {
    expect(formatDay('2026-12-12')).toBe('12/12/2026');
    expect(formatLocalStamp('2026-12-12T09:30')).toBe('12/12/2026 09:30');
    expect(localDayKey('2026-12-10T12:00:00Z')).toBe('2026-12-10');
  });
});
