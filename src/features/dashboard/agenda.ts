/** Logique pure de l'agenda de l'accueil : une semaine (7 jours), et pour un jour les départs et les retours. Heure locale. */
import { addDays, localDay } from '@/features/rentals/booking/day-availability';
import type { Rental, RentalStatus } from '@/features/rentals/types';

/** Les locations annulées n'apparaissent jamais dans l'agenda. */
const SHOWN: RentalStatus[] = ['en_attente_confirmation', 'reservee', 'confirmee', 'en_cours', 'terminee'];

export type AgendaDay = { key: string; departures: number; returns: number };
export type AgendaEvent = { kind: 'departure' | 'return'; at: string; rental: Rental };

const shown = (rental: Rental) => SHOWN.includes(rental.statut);

/** Les 7 jours à partir de `startKey`, avec le nombre de départs et de retours de chacun. */
export function agendaWeek(rentals: readonly Rental[], startKey: string): AgendaDay[] {
  const days: AgendaDay[] = Array.from({ length: 7 }, (_, i) => ({ key: addDays(startKey, i), departures: 0, returns: 0 }));
  const byKey = new Map(days.map((d) => [d.key, d] as const));
  for (const rental of rentals) {
    if (!shown(rental)) continue;
    const out = byKey.get(localDay(rental.dateDebutPrevue));
    if (out) out.departures += 1;
    const back = byKey.get(localDay(rental.dateFinPrevue));
    if (back) back.returns += 1;
  }
  return days;
}

/** Départs et retours d'un jour, dans l'ordre des heures. */
export function agendaEvents(rentals: readonly Rental[], dayKey: string): AgendaEvent[] {
  const events: AgendaEvent[] = [];
  for (const rental of rentals) {
    if (!shown(rental)) continue;
    if (localDay(rental.dateDebutPrevue) === dayKey) events.push({ kind: 'departure', at: rental.dateDebutPrevue, rental });
    if (localDay(rental.dateFinPrevue) === dayKey) events.push({ kind: 'return', at: rental.dateFinPrevue, rental });
  }
  return events.sort((a, b) => new Date(a.at).getTime() - new Date(b.at).getTime() || (a.kind === b.kind ? 0 : a.kind === 'return' ? -1 : 1));
}

/** Lundi de la semaine qui contient `dayKey` (début de semaine marocain/français). */
export function weekStart(dayKey: string): string {
  const [y, m, d] = dayKey.split('-').map(Number);
  const weekday = new Date(y, m - 1, d).getDay(); // 0 = dimanche
  return addDays(dayKey, -((weekday + 6) % 7));
}
