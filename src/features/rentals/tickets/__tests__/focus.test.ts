import { headerDate } from '../format';
import { focusQuery, parseFocus } from '../focus';

describe('focus venu de l\'accueil', () => {
  it('reconnaît les cinq chiffres et refuse le reste', () => {
    expect(parseFocus('departures', '7d')).toEqual({ focus: 'departures', period: '7d' });
    expect(parseFocus('active', undefined)).toEqual({ focus: 'active', period: 'today' });
    expect(parseFocus('nimporte', 'today')).toBeNull();
    expect(parseFocus(undefined, undefined)).toBeNull();
  });

  it('chaque chiffre demande le bon filtre au serveur', () => {
    const now = new Date(2026, 11, 10, 15, 21);
    expect(focusQuery('active', 'today', now).filter).toBe('periode_actives');
    expect(focusQuery('departures', 'today', now).filter).toBe('periode_departs');
    expect(focusQuery('returns', 'today', now).filter).toBe('periode_retours');
    expect(focusQuery('upcoming', 'today', now).filter).toBe('avenir');
    expect(focusQuery('pending', 'today', now)).toEqual({ filter: 'attente', from: null, to: null });
  });

  it('la période « aujourd\'hui » couvre une journée, 7 jours en couvre sept', () => {
    const now = new Date(2026, 11, 10, 15, 21);
    const day = focusQuery('departures', 'today', now);
    expect(new Date(day.to as string).getTime() - new Date(day.from as string).getTime()).toBe(24 * 3600 * 1000);
    const week = focusQuery('departures', '7d', now);
    expect(Math.round((new Date(week.to as string).getTime() - new Date(week.from as string).getTime()) / 86400000)).toBe(7);
  });
});

describe('date en haut de la liste', () => {
  it('vient de l\'heure donnée (donc du téléphone), à l\'heure du Maroc', () => {
    // 10 juil. 2026, 14:21 UTC = 15:21 à Casablanca (UTC+1), quel que soit le fuseau du téléphone
    expect(headerDate(Date.UTC(2026, 6, 10, 14, 21), 'fr')).toContain('15:21');
    expect(headerDate(Date.UTC(2026, 6, 10, 14, 21), 'fr')).toContain('10');
    expect(headerDate(Date.UTC(2026, 6, 10, 14, 22), 'fr')).toContain('15:22');
    expect(headerDate(Date.UTC(2027, 0, 3, 9, 5), 'fr')).not.toBe(headerDate(Date.UTC(2026, 6, 10, 14, 21), 'fr'));
  });
});
