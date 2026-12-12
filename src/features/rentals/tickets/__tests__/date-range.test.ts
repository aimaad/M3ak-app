import { periodActivity, periodRange } from '@/features/dashboard/kpis';
import type { Rental } from '@/features/rentals/types';

import { customRange, formatDays, queryOf, rangeOfDashboardPeriod, rangeOfFocus, rangeOfPreset, sameRange, withPreset } from '../date-range';

const NOW = new Date(2026, 11, 12, 15, 30, 0); // samedi 12 décembre 2026, 15 h 30 (heure du téléphone)
const day = (y: number, m: number, d: number) => new Date(y, m - 1, d).getTime();

describe('choix rapides', () => {
  it('Aujourd\'hui : de minuit à minuit', () => {
    const r = rangeOfPreset('today', NOW);
    expect([r.from.getTime(), r.to.getTime()]).toEqual([day(2026, 12, 12), day(2026, 12, 13)]);
  });
  it('7 prochains jours : à partir d\'aujourd\'hui', () => {
    const r = rangeOfPreset('next7', NOW);
    expect([r.from.getTime(), r.to.getTime()]).toEqual([day(2026, 12, 12), day(2026, 12, 19)]);
  });
  it('7 et 30 derniers jours : exactement la période de l\'accueil', () => {
    for (const [preset, period] of [['last7', '7d'], ['last30', '30d'], ['today', 'today']] as const) {
      const home = periodRange(period, NOW);
      const mine = rangeOfPreset(preset, NOW);
      expect([mine.from.getTime(), mine.to.getTime()]).toEqual([home.from.getTime(), home.to.getTime()]);
    }
  });
  it('Ce mois-ci et Mois dernier', () => {
    const a = rangeOfPreset('thisMonth', NOW);
    const b = rangeOfPreset('lastMonth', NOW);
    expect([a.from.getTime(), a.to.getTime()]).toEqual([day(2026, 12, 1), day(2027, 1, 1)]);
    expect([b.from.getTime(), b.to.getTime()]).toEqual([day(2026, 11, 1), day(2026, 12, 1)]);
  });
});

describe('dates choisies dans le calendrier', () => {
  it('premier et dernier jour inclus ; ordre libre ; un seul jour', () => {
    const a = customRange(new Date(2026, 11, 7), new Date(2026, 11, 1));
    expect([a.from.getTime(), a.to.getTime(), a.preset]).toEqual([day(2026, 12, 1), day(2026, 12, 8), null]);
    const one = customRange(new Date(2026, 11, 5, 14), null);
    expect([one.from.getTime(), one.to.getTime()]).toEqual([day(2026, 12, 5), day(2026, 12, 6)]);
  });
  it('une plage identique à un choix rapide en reprend le nom', () => {
    expect(withPreset({ from: new Date(2026, 11, 12), to: new Date(2026, 11, 13) }, NOW).preset).toBe('today');
    expect(withPreset({ from: new Date(2026, 11, 1), to: new Date(2026, 11, 8) }, NOW).preset).toBeNull();
  });
  it('libellé : « 12 déc. », « 1 – 7 déc. », « 28 nov. – 3 déc. »', () => {
    expect(formatDays(customRange(new Date(2026, 11, 12), null), 'fr')).toMatch(/^12 déc/);
    expect(formatDays(customRange(new Date(2026, 11, 1), new Date(2026, 11, 7)), 'fr')).toMatch(/^1 – 7 déc/);
    expect(formatDays(customRange(new Date(2026, 10, 28), new Date(2026, 11, 3)), 'fr')).toMatch(/^28 nov\.? – 3 déc/);
  });
  it('envoi au serveur : bornes en ISO, ou rien', () => {
    expect(queryOf(null)).toEqual({ dateFrom: null, dateTo: null });
    const r = rangeOfPreset('today', NOW);
    expect(queryOf(r)).toEqual({ dateFrom: r.from.toISOString(), dateTo: r.to.toISOString() });
  });
  it('sameRange compare les bornes', () => {
    expect(sameRange(rangeOfPreset('today', NOW), rangeOfPreset('today', NOW))).toBe(true);
    expect(sameRange(rangeOfPreset('today', NOW), null)).toBe(false);
    expect(sameRange(null, null)).toBe(true);
  });
});

describe('arrivée depuis l\'accueil : tuile + période', () => {
  it('départs, retours et actives : la période de l\'accueil, avec son nom', () => {
    expect(rangeOfFocus('departures', '7d', NOW)?.preset).toBe('last7');
    expect(rangeOfFocus('returns', '30d', NOW)?.preset).toBe('last30');
    expect(rangeOfFocus('active', 'today', NOW)?.preset).toBe('today');
    expect(sameRange(rangeOfFocus('departures', '7d', NOW), rangeOfDashboardPeriod('7d', NOW))).toBe(true);
  });
  it('« à venir » : 8 jours comme le chiffre de l\'accueil ; « en attente » : pas de période', () => {
    const r = rangeOfFocus('upcoming', 'today', NOW);
    expect([r?.from.getTime(), r?.to.getTime()]).toEqual([day(2026, 12, 12), day(2026, 12, 20)]);
    expect(rangeOfFocus('pending', '7d', NOW)).toBeNull();
  });
});

// Mêmes locations que le test SQL « rentals-ticket-list » : 3 locations parties chevauchent les 7 derniers jours, quelle que soit la règle de l'accueil ou du serveur.
describe('mêmes nombres que le serveur (jumeau du test SQL)', () => {
  const at = (days: number) => new Date(NOW.getTime() + days * 86_400_000).toISOString();
  const r = (id: string, o: Partial<Rental>) => ({ id, statut: 'en_cours', dateDebutPrevue: at(-1), dateFinPrevue: at(1), dateDepartReel: null, dateRetourReel: null, ...o }) as Rental;
  const fixture: Rental[] = [
    r('retard', { dateDebutPrevue: at(-6), dateFinPrevue: at(-2), dateDepartReel: at(-6) }), // parti il y a 6 jours, pas rendu
    r('retour-aujourdhui', { dateDebutPrevue: at(-3), dateFinPrevue: at(0.1), dateDepartReel: at(-3) }),
    r('route', { dateDebutPrevue: at(-1), dateFinPrevue: at(4), dateDepartReel: at(-1) }),
    r('a-venir', { statut: 'confirmee', dateDebutPrevue: at(20), dateFinPrevue: at(22) }),
    r('annulee', { statut: 'annulee', dateDebutPrevue: at(40), dateFinPrevue: at(42) }),
    ...Array.from({ length: 14 }, (_, i) => r(`t${i}`, { statut: 'terminee', dateDebutPrevue: at(-(43 + i * 3)), dateFinPrevue: at(-(41 + i * 3)), dateDepartReel: at(-(43 + i * 3)), dateRetourReel: at(-(41 + i * 3)) })),
  ];
  it('accueil : 3 locations actives sur 7 jours (le retard ancien compte) et sur 30 jours', () => {
    expect(periodActivity(fixture, NOW, periodRange('7d', NOW), '7d').active).toBe(3);
    expect(periodActivity(fixture, NOW, periodRange('30d', NOW), '30d').active).toBe(3);
  });
  it('accueil « aujourd\'hui » : les locations en cours (le retard ancien reste visible)', () => {
    expect(periodActivity(fixture, NOW, periodRange('today', NOW), 'today').active).toBe(3);
  });
});
