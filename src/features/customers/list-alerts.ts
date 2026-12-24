import type { Customer } from './types';

/** Même prénom + nom (sans tenir compte des majuscules, accents et espaces en trop) qu'un AUTRE client actif. */
function nameKey(raw: string): string {
  return raw.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
}

export function duplicateNameIds(customers: Customer[]): Set<string> {
  const groups = new Map<string, string[]>();
  for (const c of customers) {
    if (c.archivedAt) continue;
    const key = nameKey(c.nomComplet);
    if (!key) continue;
    groups.set(key, [...(groups.get(key) ?? []), c.id]);
  }
  const out = new Set<string>();
  for (const ids of groups.values()) if (ids.length > 1) ids.forEach((id) => out.add(id));
  return out;
}

/** Ni CIN ni passeport : ni dans la fiche, ni dans un document de ce type. */
export function missingIdentity(c: Customer): boolean {
  if (c.cinOuPasseport && c.cinOuPasseport.trim()) return false;
  return !c.documents.some((d) => d.type === 'cin' || d.type === 'passeport');
}

/** « +212612345678 » → « +212 6 12 34 56 78 » ; sinon les chiffres par paires. */
export function formatPhoneGroups(raw: string | null | undefined): string {
  const digits = (raw ?? '').replace(/[^\d+]/g, '');
  if (!digits) return '';
  const intl = digits.match(/^(?:\+|00)212(\d{9})$/);
  const national = digits.match(/^0(\d{9})$/);
  const nine = intl?.[1] ?? national?.[1];
  if (nine) return `${intl ? '+212' : '0'} ${nine[0]} ${nine.slice(1).match(/\d{2}/g)?.join(' ') ?? ''}`.replace(/\s+$/, '');
  const plus = digits.startsWith('+') ? '+' : '';
  const body = digits.replace(/\D/g, '');
  return plus + (body.match(/\d{1,2}/g)?.join(' ') ?? '');
}

export function initialsOf(name: string): string {
  return name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]?.toUpperCase() ?? '').join('');
}

/** Clients actifs dont au moins un document expire dans les `withinDays` jours (même règle que le compteur « Docs bientôt expirés »). */
export function expiringSoonCustomers(customers: Customer[], withinDays = 30, now: Date = new Date()): Customer[] {
  const limit = new Date(now);
  limit.setDate(limit.getDate() + withinDays);
  return customers.filter((c) => !c.archivedAt && c.documents.some((d) => d.expiresAt && new Date(d.expiresAt).getTime() <= limit.getTime()));
}
