import { DASHBOARD_PERIODS, periodRange, RENTAL_FOCUSES, type DashboardPeriod, type RentalFocus } from '@/features/dashboard/kpis';

import type { ListFilter } from './model';

/** Ce que demande un chiffre de l'accueil à la liste en billets : un filtre du serveur et, au besoin, la période (heure du téléphone, comme les chiffres de l'accueil). */
export type FocusQuery = { filter: ListFilter; from: string | null; to: string | null };

export function parseFocus(focus: string | undefined, period: string | undefined): { focus: RentalFocus; period: DashboardPeriod } | null {
  if (!RENTAL_FOCUSES.includes(focus as RentalFocus)) return null;
  return { focus: focus as RentalFocus, period: DASHBOARD_PERIODS.includes(period as DashboardPeriod) ? (period as DashboardPeriod) : 'today' };
}

export function focusQuery(focus: RentalFocus, period: DashboardPeriod, now: Date = new Date()): FocusQuery {
  const range = periodRange(period, now);
  const iso = (d: Date) => d.toISOString();
  switch (focus) {
    case 'active': return { filter: 'periode_actives', from: iso(range.from), to: iso(range.to) };
    case 'departures': return { filter: 'periode_departs', from: iso(range.from), to: iso(range.to) };
    case 'returns': return { filter: 'periode_retours', from: iso(range.from), to: iso(range.to) };
    case 'upcoming': {
      return { filter: 'avenir', from: iso(new Date(now.getFullYear(), now.getMonth(), now.getDate())), to: iso(new Date(now.getFullYear(), now.getMonth(), now.getDate() + 8)) };
    }
    case 'pending': return { filter: 'attente', from: null, to: null };
  }
}
