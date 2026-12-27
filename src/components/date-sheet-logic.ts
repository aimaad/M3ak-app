/** Logique pure du sélecteur de date : pages d'années, bornes. Les dates sont des textes AAAA-MM-JJ. */

export const YEARS_PER_PAGE = 12;

/** Première année de la page qui contient `year` (pages de 12 : 2016-2027, 2028-2039…). */
export function yearPageStart(year: number): number {
  return Math.floor(year / YEARS_PER_PAGE) * YEARS_PER_PAGE;
}

export function yearsOfPage(start: number): number[] {
  return Array.from({ length: YEARS_PER_PAGE }, (_, i) => start + i);
}

/** Une année est choisissable si elle touche l'intervalle [min, max] (bornes facultatives). */
export function yearAllowed(year: number, min?: string, max?: string): boolean {
  if (min && year < Number(min.slice(0, 4))) return false;
  if (max && year > Number(max.slice(0, 4))) return false;
  return true;
}

/** Ramène un jour dans les bornes (utile pour le premier mois affiché et pour « Aujourd'hui »). */
export function clampDay(day: string, min?: string, max?: string): string {
  if (min && day < min) return min;
  if (max && day > max) return max;
  return day;
}

/** Même mois et même jour dans une autre année (29 février → 28 février si l'année n'est pas bissextile). */
export function withYear(day: string, year: number): string {
  const [, month, d] = day.split('-');
  const dayNum = Math.min(Number(d), new Date(year, Number(month), 0).getDate());
  return `${String(year).padStart(4, '0')}-${month}-${String(dayNum).padStart(2, '0')}`;
}
