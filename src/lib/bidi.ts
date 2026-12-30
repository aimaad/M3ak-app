/**
 * Chiffres et numéros en arabe : dans un texte écrit de droite à gauche, « +212 661 234 567 » ou « 12/05/2026 » se
 * retrouvent réordonnés (le « + » passe à la fin, les groupes s'inversent). On isole chaque suite de chiffres dans une
 * « bulle » gauche-droite invisible (U+2066 … U+2069) : le numéro garde son ordre, le reste du texte reste en arabe.
 */
const LRI = '\u2066';
const PDI = '\u2069';

// Une suite de chiffres éventuellement précédée de « + » et séparée par espaces, points, tirets, barres, deux-points, parenthèses.
const NUMBER_RUN = /\+?\(?\d[\d\s.\-/:()]*\d\)?|\d/g;

export function isolateNumbers(text: string): string {
  if (!/\d/.test(text) || text.includes(LRI)) return text;
  return text.replace(NUMBER_RUN, (run) => {
    const trimmed = run.replace(/\s+$/, '');
    const trailing = run.slice(trimmed.length);
    return `${LRI}${trimmed}${PDI}${trailing}`;
  });
}

/** N'agit qu'en arabe ; laisse intacts les enfants qui ne sont pas du texte. */
export function isolateNumbersIn(children: unknown, language: string | undefined): unknown {
  if (language !== 'ar') return children;
  if (typeof children === 'string') return isolateNumbers(children);
  if (Array.isArray(children)) return children.map((child) => (typeof child === 'string' ? isolateNumbers(child) : child));
  return children;
}
