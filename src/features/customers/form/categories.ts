/** Catégories de permis proposées en cases à cocher ; les autres valeurs déjà saisies sont conservées telles quelles. */
export const LICENCE_CATEGORIES = ['A', 'B', 'C', 'D', 'E', 'EB'] as const;

export function parseCategories(raw: string): string[] {
  return raw.split(/[,;\s]+/).map((c) => c.trim().toUpperCase()).filter(Boolean);
}

/** Coche / décoche une catégorie ; enregistrement dans le même champ qu'avant (« B, C »). */
export function toggleCategory(raw: string, category: string): string {
  const current = parseCategories(raw);
  const next = current.includes(category) ? current.filter((c) => c !== category) : [...current, category];
  const known = LICENCE_CATEGORIES.filter((c) => next.includes(c));
  const extra = next.filter((c) => !(LICENCE_CATEGORIES as readonly string[]).includes(c));
  return [...known, ...extra].join(', ');
}

/** Saisie du numéro de téléphone avec « +212 » dans la case de gauche. Un numéro étranger (commençant par + autre que +212) est gardé tel quel. */
export function splitPhone(value: string): { foreign: boolean; rest: string } {
  const v = value.trim();
  if (v.startsWith('+') && !v.startsWith('+212')) return { foreign: true, rest: v };
  return { foreign: false, rest: v.replace(/^\+212\s*/, '').replace(/^0+/, '') };
}

export function joinPhone(text: string): string {
  const t = text.trim();
  if (!t) return '';
  if (t.startsWith('+')) return t;
  return `+212 ${t.replace(/^0+/, '')}`;
}
