import type { CustomerDocument } from '@/features/customers/types';

export type LicenceStatus =
  | { status: 'valid'; expiresAt: string }
  | { status: 'expired'; expiresAt: string }
  /** Aucun permis enregistré, ou sans date d'expiration : on ne peut pas dire s'il est valide. Avertissement, jamais un blocage. */
  | { status: 'unknown' };

const day = (value: string) => value.slice(0, 10);

/** État du permis d'un client (ou conducteur) à une date donnée (AAAA-MM-JJ), d'après ses documents de type « permis ». */
export function licenceStatus(documents: Pick<CustomerDocument, 'type' | 'expiresAt'>[], onDay: string): LicenceStatus {
  const dated = documents.filter((doc) => doc.type === 'permis' && !!doc.expiresAt).map((doc) => day(doc.expiresAt as string));
  if (dated.length === 0) return { status: 'unknown' };
  const latest = dated.reduce((a, b) => (a >= b ? a : b));
  return latest >= onDay ? { status: 'valid', expiresAt: latest } : { status: 'expired', expiresAt: latest };
}

/** Le permis est valable au départ mais expire avant le retour : avertissement non bloquant (si la politique de l'agence l'exige). */
export function licenceExpiresDuring(status: LicenceStatus, startDay: string, endDay: string): boolean {
  return status.status === 'valid' && status.expiresAt >= startDay && status.expiresAt < endDay;
}
