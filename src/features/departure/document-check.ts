// Verdict d'un document d'identité pour LA LOCATION (et pas seulement pour aujourd'hui) : expiré, expire avant la fin de la location, date inconnue.
// La gravité (bloquant / avertissement) vient du serveur (rental_departure_check) : l'écran affiche exactement ce qui bloque la confirmation.
import { expiresBefore } from '@/features/customers/documents';
import type { DepartureCheck, DepartureIssue, DepartureParty } from '@/features/rentals/departure-check';

export type DocumentVerdict = { kind: 'ok' | 'unknown' | 'expired' | 'beforeEnd'; blocking: boolean };

/** Préfixe des anomalies serveur qui concernent ce type de document (le permis, ou la pièce d'identité). */
const codePrefix = (docType: string): string | null => (docType === 'permis' ? 'licence_' : docType === 'cin' || docType === 'passeport' ? 'id_' : null);

const blockingCode = (issues: readonly DepartureIssue[], docType: string, suffix: string): boolean => {
  const prefix = codePrefix(docType);
  return prefix !== null && issues.some((i) => i.code === `${prefix}${suffix}` && i.severity === 'blocking');
};

/** `endISO` : fin prévue de la location. `today` : date du jour (injectable pour les tests). */
export function documentVerdict(doc: { type: string; expiresAt: string | null }, issues: readonly DepartureIssue[], endISO: string, today: Date = new Date()): DocumentVerdict {
  if (!doc.expiresAt) return { kind: 'unknown', blocking: false };
  if (doc.expiresAt.slice(0, 10) < today.toISOString().slice(0, 10)) return { kind: 'expired', blocking: blockingCode(issues, doc.type, 'expired') };
  if (expiresBefore({ expiresAt: doc.expiresAt }, endISO)) return { kind: 'beforeEnd', blocking: blockingCode(issues, doc.type, 'expires_before_end') };
  return { kind: 'ok', blocking: false };
}

/** Anomalies qui empêchent de cocher « J'ai vu les originaux », avec la personne concernée. */
export function blockingIssues(check: Pick<DepartureCheck, 'parties'>): { party: DepartureParty['name']; code: string }[] {
  return check.parties.flatMap((party) => party.issues.filter((i) => i.severity === 'blocking').map((i) => ({ party: party.name, code: i.code })));
}
