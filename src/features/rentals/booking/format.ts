import { plateKind, splitPlate } from '@/features/vehicles/add/plate';
import { LRI, PDI } from '@/features/vehicles/plate-bidi';

/** Numéro de plaque seul (« 5002 ») pour les textes : la plaque complète ne s'écrit qu'avec le composant de plaque, jamais en texte (l'ordre s'inverse en arabe). */
export function plateNumberOf(plate: string): string {
  const value = plateKind(plate) === 'moroccan' ? splitPlate(plate).number : plate;
  return value ? `${LRI}${value}${PDI}` : value;
}

/** « 4 → 5 déc. » (ou « 28 nov. → 2 déc. » si les mois diffèrent), à partir de deux jours AAAA-MM-JJ. */
export function rangeLabel(start: string, end: string, locale: string): string {
  const a = new Date(`${start}T12:00:00`);
  const b = new Date(`${end}T12:00:00`);
  const sameMonth = a.getMonth() === b.getMonth() && a.getFullYear() === b.getFullYear();
  const first = a.toLocaleDateString(locale, sameMonth ? { day: 'numeric' } : { day: 'numeric', month: 'short' });
  return `${first} → ${b.toLocaleDateString(locale, { day: 'numeric', month: 'short' })}`;
}
