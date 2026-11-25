/** Hauteur d'une ligne de jours du calendrier (px) : sert à retrouver le jour sous le doigt quand on glisse. */
export const CELL_HEIGHT = 40;

/**
 * Jour (AAAA-MM-JJ) sous un point (x, y) du calendrier, ou null si le point est hors du mois affiché.
 * `month` = premier jour du mois (AAAA-MM-01), `width` = largeur de la grille, `rtl` = lecture de droite à gauche (le lundi est à droite).
 * La semaine commence le lundi ; les cases vides avant le 1er et après le dernier jour renvoient null.
 */
export function dayAtPoint(month: string, x: number, y: number, width: number, rtl: boolean): string | null {
  if (width <= 0 || x < 0 || y < 0 || x >= width) return null;
  const [year, monthNumber] = month.split('-').map(Number);
  const column = Math.floor(x / (width / 7));
  const weekdayIndex = rtl ? 6 - column : column;
  const row = Math.floor(y / CELL_HEIGHT);
  const offset = (new Date(year, monthNumber - 1, 1).getDay() + 6) % 7; // lundi = 0
  const day = row * 7 + weekdayIndex - offset + 1;
  const lastDay = new Date(year, monthNumber, 0).getDate();
  if (day < 1 || day > lastDay) return null;
  return `${year}-${String(monthNumber).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

/** Plage choisie en glissant : du jour où le doigt a commencé au jour où il est maintenant (dans les deux sens), sans jamais remonter avant `today`. */
export function dragRange(startDay: string, currentDay: string, today: string): { start: string; end: string } {
  const a = startDay < today ? today : startDay;
  const b = currentDay < today ? today : currentDay;
  return a <= b ? { start: a, end: b } : { start: b, end: a };
}
