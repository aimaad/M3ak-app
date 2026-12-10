/** Fuseau de l'agence pour « le jour du départ » : le même que le serveur (migration 0131). */
export const AGENCY_TIME_ZONE = 'Africa/Casablanca';

/** Jour local AAAA-MM-JJ d'un instant, dans le fuseau de l'agence. */
export function localDayKey(value: string | Date): string {
  const date = typeof value === 'string' ? new Date(value) : value;
  return new Intl.DateTimeFormat('en-CA', { timeZone: AGENCY_TIME_ZONE, year: 'numeric', month: '2-digit', day: '2-digit' }).format(date);
}

/**
 * Jour prévu du départ SI le départ n'est pas possible aujourd'hui (location confirmée dont le début prévu est un autre jour), sinon null.
 * Le serveur applique la même règle (start_rental_with_contract) ; ceci permet seulement d'avertir dès l'ouverture du parcours.
 */
export function wrongDepartureDay(rental: { statut: string; dateDebutPrevue: string } | null | undefined, now: Date = new Date()): string | null {
  if (!rental || !['confirmee', 'reservee'].includes(rental.statut)) return null;
  const planned = localDayKey(rental.dateDebutPrevue);
  return planned === localDayKey(now) ? null : planned;
}

/** « 2026-12-12 » → « 12/12/2026 ». */
export function formatDay(day: string): string {
  return day.split('-').reverse().join('/');
}

/** « 2026-12-12T09:30 » → « 12/12/2026 09:30 » (dates locales renvoyées par le serveur). */
export function formatLocalStamp(stamp: string): string {
  const [day, time] = stamp.split('T');
  return `${formatDay(day)}${time ? ` ${time}` : ''}`;
}
