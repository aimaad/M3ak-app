// Quelle agence pour cet appel ? Jamais « la première » : l'app envoie l'agence concernée (en-tête x-agency-id) et on vérifie l'appartenance à CETTE agence.
// Sans en-tête (ancienne version de l'app), seul un utilisateur qui n'appartient qu'à UNE agence est accepté ; plusieurs agences sans précision = refus. Module pur, testé.

export type MembershipRow = { agency_id: string; role: string };
export type PickResult = { ok: true; membership: MembershipRow } | { ok: false; error: 'not_member' | 'agency_required' };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function pickMembership(rows: MembershipRow[], requested: string | null | undefined): PickResult {
  if (requested) {
    if (!UUID.test(requested)) return { ok: false, error: 'not_member' };
    const match = rows.find((r) => r.agency_id.toLowerCase() === requested.toLowerCase());
    return match ? { ok: true, membership: match } : { ok: false, error: 'not_member' };
  }
  if (rows.length === 1) return { ok: true, membership: rows[0] };
  return { ok: false, error: rows.length === 0 ? 'not_member' : 'agency_required' };
}

/** Comparaison de secrets en temps constant (aucune information sur le nombre de caractères exacts) : le temps ne dépend que de la longueur la plus grande. */
export function timingSafeEqualStrings(a: string | null | undefined, b: string | null | undefined): boolean {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  const enc = new TextEncoder();
  const x = enc.encode(a);
  const y = enc.encode(b);
  const length = Math.max(x.length, y.length);
  let diff = x.length ^ y.length;
  for (let i = 0; i < length; i++) diff |= (x[i] ?? 0) ^ (y[i] ?? 0);
  return diff === 0;
}
