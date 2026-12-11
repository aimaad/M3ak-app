/** Logique pure de la prolongation : date de retour proposée, texte de disponibilité, état d'un avenant. Aucun calcul de prix (le serveur le fait). */

export const EXTENSION_OPTIONS = [1, 2, 3, 7] as const;
const DAY_MS = 86_400_000;

/** Nouvelle date de retour : l'ancienne + n jours, même heure. */
export function newEndAfterDays(currentEndIso: string, days: number): string {
  return new Date(Date.parse(currentEndIso) + days * DAY_MS).toISOString();
}

/** Nombre de jours (entier) entre l'ancien retour et une date choisie dans le calendrier (même heure que l'ancien retour). */
export function daysBetween(currentEndIso: string, newEndIso: string): number {
  return Math.round((Date.parse(newEndIso) - Date.parse(currentEndIso)) / DAY_MS);
}

/** Date choisie au calendrier (AAAA-MM-JJ) + heure du retour actuel. */
export function endFromCalendarDay(currentEndIso: string, dayKey: string): string {
  return `${dayKey}T${currentEndIso.slice(11)}`;
}

export type ExtensionPreview = {
  oldEnd: string;
  newEnd: string;
  extraDays: number;
  free: boolean;
  conflictFrom: string | null;
  conflictClient: string | null;
  amountsVisible: boolean;
  perDay: number | null;
  daysPrice: number | null;
  optionsPrice: number | null;
  optionsPerDay: number | null;
  extraTotal: number | null;
};

export function previewFromRpc(data: unknown): ExtensionPreview {
  const d = (data ?? {}) as Record<string, unknown>;
  const num = (v: unknown): number | null => (v === null || v === undefined ? null : Number(v));
  return {
    oldEnd: String(d.old_end ?? ''), newEnd: String(d.new_end ?? ''), extraDays: Number(d.extra_days ?? 0), free: d.free === true,
    conflictFrom: (d.conflict_from as string | null) ?? null, conflictClient: (d.conflict_client as string | null) ?? null,
    amountsVisible: d.amounts_visible === true, perDay: num(d.per_day), daysPrice: num(d.days_price), optionsPrice: num(d.options_price),
    optionsPerDay: num(d.options_per_day), extraTotal: num(d.extra_total),
  };
}

/** Combien de jours en plus au maximum avant la réservation suivante (null = aucune). Au moins 0. */
export function maxFreeDays(currentEndIso: string, conflictFromIso: string | null): number | null {
  if (!conflictFromIso) return null;
  return Math.max(0, Math.floor((Date.parse(conflictFromIso) - Date.parse(currentEndIso)) / DAY_MS));
}

export type ExtensionMode = 'present' | 'distance';
export type PayWhen = 'maintenant' | 'au_retour';

export type AvenantStatus = 'signe' | 'accord_distance' | 'signe_au_retour';
export type Avenant = {
  id: string; rentalId: string; numero: number; oldEnd: string; newEnd: string; extraDays: number; amount: number | null; amountsVisible: boolean;
  mode: ExtensionMode; pay: PayWhen; status: AvenantStatus; signedAt: string | null; agreedAt: string; createdByFirstName: string | null; clientSignaturePath: string | null;
};

export function avenantFromRow(r: Record<string, unknown>): Avenant {
  return {
    id: String(r.id), rentalId: String(r.rental_id), numero: Number(r.numero), oldEnd: String(r.ancien_retour), newEnd: String(r.nouveau_retour),
    extraDays: Number(r.jours_en_plus), amount: r.montant_en_plus === null || r.montant_en_plus === undefined ? null : Number(r.montant_en_plus), amountsVisible: r.amounts_visible === true,
    mode: r.mode as ExtensionMode, pay: r.paiement as PayWhen, status: r.statut as AvenantStatus, signedAt: (r.signed_at as string | null) ?? null,
    agreedAt: String(r.agreed_at), createdByFirstName: (r.created_by_first_name as string | null) ?? null, clientSignaturePath: (r.client_signature_path as string | null) ?? null,
  };
}

/** Avenants dont le client n'a pas encore signé (accord à distance) : à signer au retour, avant la clôture. */
export function pendingAvenants(list: Avenant[]): Avenant[] {
  return list.filter((a) => a.status === 'accord_distance');
}

/** Clé d'état affichée dans le billet et dans Documents : « Signé » ou « Accord à distance · à signer au retour ». */
export function avenantStateKey(a: Pick<Avenant, 'status'>): 'signed' | 'remotePending' {
  return a.status === 'accord_distance' ? 'remotePending' : 'signed';
}

/** Codes d'erreur renvoyés par le serveur → clé de traduction. */
export function extensionErrorKey(error: unknown): string {
  const message = error instanceof Error ? error.message : typeof error === 'object' && error && 'message' in error ? String((error as { message: unknown }).message) : '';
  for (const code of ['extend_conflict', 'rental_not_extendable', 'extension_not_after_end', 'extension_too_long', 'extension_signature_required', 'rental_not_found']) {
    if (message.includes(code)) return `locations.extend.errors.${code}`;
  }
  return 'locations.extend.errors.unknown';
}
