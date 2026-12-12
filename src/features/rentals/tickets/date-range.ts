/**
 * Filtre de dates de la page Locations (heure du téléphone). Les bornes sont envoyées au serveur en ISO ; la règle de chevauchement
 * est celle du serveur (`rental_in_period`), la même que pour les chiffres de l'accueil : une location est retenue si sa période
 * chevauche la période choisie ; pour une location pas encore rendue, la fin est « maintenant » (un retard ancien reste visible avec « Aujourd'hui »).
 */
import { DASHBOARD_PERIODS, periodRange, type DashboardPeriod, type RentalFocus } from '@/features/dashboard/kpis';

export type DatePreset = 'today' | 'next7' | 'last7' | 'last30' | 'thisMonth' | 'lastMonth';
export const DATE_PRESETS: DatePreset[] = ['today', 'next7', 'last7', 'last30', 'thisMonth', 'lastMonth'];

/** `to` est EXCLUE (minuit du lendemain du dernier jour). */
export type DateRange = { from: Date; to: Date; preset: DatePreset | null };

const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
const addDays = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);

export function rangeOfPreset(preset: DatePreset, now: Date = new Date()): DateRange {
  const today = startOfDay(now);
  switch (preset) {
    case 'today': return { from: today, to: addDays(today, 1), preset };
    case 'next7': return { from: today, to: addDays(today, 7), preset };
    case 'last7': return { from: addDays(today, -6), to: addDays(today, 1), preset };
    case 'last30': return { from: addDays(today, -29), to: addDays(today, 1), preset };
    case 'thisMonth': return { from: new Date(now.getFullYear(), now.getMonth(), 1), to: new Date(now.getFullYear(), now.getMonth() + 1, 1), preset };
    case 'lastMonth': return { from: new Date(now.getFullYear(), now.getMonth() - 1, 1), to: new Date(now.getFullYear(), now.getMonth(), 1), preset };
  }
}

/** Dates choisies dans le calendrier : premier et dernier jour INCLUS (dans n'importe quel ordre). Un seul jour : début = fin. */
export function customRange(a: Date, b: Date | null): DateRange {
  const first = startOfDay(a);
  const last = startOfDay(b ?? a);
  const [from, end] = first.getTime() <= last.getTime() ? [first, last] : [last, first];
  return { from, to: addDays(end, 1), preset: null };
}

export const sameRange = (a: DateRange | null, b: DateRange | null) => (a === null || b === null ? a === b : a.from.getTime() === b.from.getTime() && a.to.getTime() === b.to.getTime());

/** Une plage qui correspond exactement à un choix rapide reprend son nom (« Aujourd'hui », « 7 derniers jours »…). */
export function withPreset(range: { from: Date; to: Date }, now: Date = new Date()): DateRange {
  const hit = DATE_PRESETS.find((p) => { const r = rangeOfPreset(p, now); return r.from.getTime() === range.from.getTime() && r.to.getTime() === range.to.getTime(); });
  return { from: range.from, to: range.to, preset: hit ?? null };
}

export function queryOf(range: DateRange | null): { dateFrom: string | null; dateTo: string | null } {
  return range ? { dateFrom: range.from.toISOString(), dateTo: range.to.toISOString() } : { dateFrom: null, dateTo: null };
}

/** Période de l'accueil (Aujourd'hui / 7 jours / 30 jours) → même plage que les chiffres de l'accueil. */
export function rangeOfDashboardPeriod(period: DashboardPeriod, now: Date = new Date()): DateRange {
  const r = periodRange(period, now);
  return withPreset({ from: r.from, to: r.to }, now);
}

/** Plage de dates correspondant à un chiffre de l'accueil (null : pas de période, ex. « en attente de confirmation »). */
export function rangeOfFocus(focus: RentalFocus, period: DashboardPeriod, now: Date = new Date()): DateRange | null {
  if (focus === 'pending') return null;
  if (focus === 'upcoming') {
    const today = startOfDay(now);
    return withPreset({ from: today, to: addDays(today, 8) }, now);
  }
  return DASHBOARD_PERIODS.includes(period) ? rangeOfDashboardPeriod(period, now) : null;
}

/** « 12 déc. », « 1 – 7 déc. », « 28 nov. – 3 déc. » : jours INCLUS, heure du téléphone. */
export function formatDays(range: { from: Date; to: Date }, language: string): string {
  const locale = language === 'ar' ? 'ar-MA' : 'fr-FR';
  const last = addDays(range.to, -1);
  const day = (d: Date) => d.toLocaleDateString(locale, { day: 'numeric', month: 'short' });
  if (last.getTime() <= range.from.getTime()) return day(range.from);
  if (range.from.getMonth() === last.getMonth() && range.from.getFullYear() === last.getFullYear()) {
    return `${range.from.toLocaleDateString(locale, { day: 'numeric' })} – ${day(last)}`;
  }
  return `${day(range.from)} – ${day(last)}`;
}

export function monthDays(year: number, month: number): number {
  return new Date(year, month + 1, 0).getDate();
}
