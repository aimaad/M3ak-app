/** Dates des billets : toujours à l'heure LOCALE du téléphone (la même que l'horloge de l'utilisateur). Le serveur garde Africa/Casablanca. */
function localeOf(language: string): string {
  return language === 'ar' ? 'ar-MA-u-nu-latn' : 'fr-FR';
}

const up1 = (s: string) => s.charAt(0).toLocaleUpperCase() + s.slice(1);

export function dayMonth(iso: string, language: string): string {
  return new Intl.DateTimeFormat(localeOf(language), { day: 'numeric', month: 'short' }).format(new Date(iso)).replace('.', '');
}

/** « 12 OCT » : jour et mois abrégé en majuscules (gros chiffres du billet ouvert). */
export function dayMonthCaps(iso: string, language: string): string {
  const d = new Date(iso);
  const day = new Intl.DateTimeFormat(localeOf(language), { day: '2-digit' }).format(d);
  const month = new Intl.DateTimeFormat(localeOf(language), { month: 'short' }).format(d).replace('.', '');
  return `${day} ${month}`.toLocaleUpperCase(localeOf(language));
}

export function weekdayTime(iso: string, language: string): string {
  const d = new Date(iso);
  const wd = new Intl.DateTimeFormat(localeOf(language), { weekday: 'short' }).format(d).replace('.', '');
  const time = new Intl.DateTimeFormat('fr-FR', { hour: '2-digit', minute: '2-digit', hour12: false }).format(d);
  return `${wd} · ${time}`;
}

/** « lun. 07:00 » : jour abrégé et heure, sous les gros chiffres du billet ouvert. */
export function weekdayHour(iso: string, language: string): string {
  const d = new Date(iso);
  const wd = new Intl.DateTimeFormat(localeOf(language), { weekday: 'short' }).format(d);
  const time = new Intl.DateTimeFormat('fr-FR', { hour: '2-digit', minute: '2-digit', hour12: false }).format(d);
  return `${wd} ${time}`;
}

/** « Vendredi 11 décembre · 23:24 » : en-tête de l'écran, à l'heure du téléphone. */
export function headerDate(nowMs: number, language: string): string {
  const d = new Date(nowMs);
  const date = new Intl.DateTimeFormat(localeOf(language), { weekday: 'long', day: 'numeric', month: 'long' }).format(d);
  const time = new Intl.DateTimeFormat('fr-FR', { hour: '2-digit', minute: '2-digit', hour12: false }).format(d);
  return `${up1(date)} · ${time}`;
}
