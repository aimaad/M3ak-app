/** Dates des billets, toujours à l'heure du Maroc (Africa/Casablanca), quel que soit le fuseau du téléphone. */
const TZ = 'Africa/Casablanca';

function localeOf(language: string): string {
  return language === 'ar' ? 'ar-MA-u-nu-latn' : 'fr-FR';
}

export function dayMonth(iso: string, language: string): string {
  return new Intl.DateTimeFormat(localeOf(language), { day: 'numeric', month: 'short', timeZone: TZ }).format(new Date(iso)).replace('.', '');
}

export function weekdayTime(iso: string, language: string): string {
  const d = new Date(iso);
  const wd = new Intl.DateTimeFormat(localeOf(language), { weekday: 'short', timeZone: TZ }).format(d).replace('.', '');
  const time = new Intl.DateTimeFormat('fr-FR', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: TZ }).format(d);
  return `${wd} · ${time}`;
}

/** « JEU. 10 DÉC. · 15:21 » : en-tête de l'écran. */
export function headerDate(nowMs: number, language: string): string {
  const d = new Date(nowMs);
  const date = new Intl.DateTimeFormat(localeOf(language), { weekday: 'short', day: 'numeric', month: 'short', timeZone: TZ }).format(d);
  const time = new Intl.DateTimeFormat('fr-FR', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: TZ }).format(d);
  return `${date} · ${time}`.toLocaleUpperCase();
}
