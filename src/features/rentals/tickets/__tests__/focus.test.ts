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
  it('est à l\'heure LOCALE du téléphone (jamais décalée d\'une heure), en toutes lettres', () => {
    const local = new Date(2026, 11, 11, 23, 24).getTime();
    expect(headerDate(local, 'fr')).toBe('Vendredi 11 décembre · 23:24');
    expect(headerDate(new Date(2026, 6, 10, 14, 22).getTime(), 'fr')).toContain('14:22');
    expect(headerDate(new Date(2027, 0, 3, 9, 5).getTime(), 'fr')).not.toBe(headerDate(local, 'fr'));
  });
});
