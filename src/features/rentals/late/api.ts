import { getSupabase } from '@/lib/supabase';

import { parseOverview, type CallResult, type LateOverview } from './model';
import type { NoticeFacts } from './notice';

/** Tout ce que la fiche « en retard » affiche, calculé par le serveur (frais, réservations bloquées, client, relances). Montants masqués sans le droit. */
export async function fetchLateOverview(rentalId: string): Promise<LateOverview> {
  const { data, error } = await getSupabase().rpc('rental_late_overview', { p_rental_id: rentalId });
  if (error) throw error;
  return parseOverview(data);
}

/** « Résultat de l'appel ? » : écrit dans le journal par le serveur (auteur et heure du serveur). */
export async function noteCallResult(rentalId: string, result: Exclude<CallResult, null>): Promise<void> {
  const { error } = await getSupabase().rpc('note_call_result', { p_rental_id: rentalId, p_result: result });
  if (error) throw error;
}

/** Message de relance envoyé : noté dans l'historique. */
export async function noteLateMessage(rentalId: string): Promise<void> {
  const { error } = await getSupabase().rpc('note_late_message', { p_rental_id: rentalId });
  if (error) throw error;
}

/** Bloquer ou débloquer un client (propriétaire et responsable ; le serveur refuse les autres). */
export async function setCustomerBlocked(customerId: string, blocked: boolean, rentalId: string): Promise<void> {
  const { error } = await getSupabase().rpc('set_customer_blocked', { p_customer_id: customerId, p_blocked: blocked, p_rental_id: rentalId });
  if (error) throw error;
}

/** Mise en demeure : le serveur numérote, date et renvoie les faits (propriétaire qui voit les montants seulement). */
export async function issueLateNotice(rentalId: string): Promise<{ facts: NoticeFacts; overview: LateOverview }> {
  const { data, error } = await getSupabase().rpc('issue_late_notice', { p_rental_id: rentalId });
  if (error) throw error;
  const j = (data ?? {}) as Record<string, unknown>;
  return {
    facts: { noticeId: String(j.notice_id ?? ''), numero: String(j.numero ?? ''), issuedAt: String(j.issued_at ?? ''), reviewed: j.reviewed === true },
    overview: parseOverview(j.overview),
  };
}

/** « J'ai fait relire ce modèle » (propriétaire). */
export async function setNoticeReviewed(agencyId: string): Promise<void> {
  const { error } = await getSupabase().rpc('set_notice_reviewed', { p_agency_id: agencyId });
  if (error) throw error;
}

export async function fetchNoticeReviewedAt(agencyId: string): Promise<string | null> {
  const { data, error } = await getSupabase().from('agency_late_settings').select('notice_reviewed_at').eq('agency_id', agencyId).maybeSingle();
  if (error) throw error;
  return (data as { notice_reviewed_at: string | null } | null)?.notice_reviewed_at ?? null;
}

/** Dossier de non-restitution : numéro et faits donnés par le serveur (propriétaire seulement). */
export async function issueNonReturnFile(rentalId: string): Promise<{ facts: { fileId: string; numero: string; issuedAt: string }; overview: LateOverview }> {
  const { data, error } = await getSupabase().rpc('issue_non_return_file', { p_rental_id: rentalId });
  if (error) throw error;
  const j = (data ?? {}) as Record<string, unknown>;
  return { facts: { fileId: String(j.file_id ?? ''), numero: String(j.numero ?? ''), issuedAt: String(j.issued_at ?? '') }, overview: parseOverview(j.overview) };
}

export type LateMessages = { fr: string | null; ar: string | null };

/** Modèles du message de relance de l'agence (vide = modèle par défaut de l'application). */
export async function fetchLateMessages(agencyId: string): Promise<LateMessages> {
  const { data, error } = await getSupabase().from('agency_late_settings').select('message_fr, message_ar').eq('agency_id', agencyId).maybeSingle();
  if (error) throw error;
  const r = data as { message_fr: string | null; message_ar: string | null } | null;
  return { fr: r?.message_fr ?? null, ar: r?.message_ar ?? null };
}

/** Enregistre les modèles (propriétaire seulement : la sécurité de la base refuse les autres). Un texte vide revient au modèle par défaut. */
export async function saveLateMessages(agencyId: string, messages: LateMessages): Promise<void> {
  const clean = (v: string | null) => (v && v.trim() !== '' ? v.trim().slice(0, 1000) : null);
  const { error } = await getSupabase().from('agency_late_settings').upsert({ agency_id: agencyId, message_fr: clean(messages.fr), message_ar: clean(messages.ar), updated_at: new Date().toISOString() }, { onConflict: 'agency_id' });
  if (error) throw error;
}

export type TeamEvent = { action: string; at: string; firstName: string | null };

/** « Équipe » : qui a réservé, remis, encaissé. Le serveur ne répond qu'au propriétaire et aux responsables (liste vide pour un employé). */
export async function fetchRentalTeam(rentalId: string): Promise<TeamEvent[]> {
  const { data, error } = await getSupabase().rpc('rental_team', { p_rental_id: rentalId });
  if (error) throw error;
  return ((data ?? []) as { action: string; at: string; first_name: string | null }[]).map((r) => ({ action: r.action, at: r.at, firstName: r.first_name }));
}

/** Écrit « mise en demeure établie » dans le journal, seulement si son PDF est bien enregistré (le serveur vérifie). */
export async function logLateNotice(rentalId: string, noticeId: string): Promise<void> {
  const { error } = await getSupabase().rpc('log_late_notice', { p_rental_id: rentalId, p_notice_id: noticeId });
  if (error) throw error;
}

/** Fabrication échouée : supprime le numéro réservé (refusé si le PDF est déjà enregistré). Ne lève jamais : c'est un nettoyage. */
export async function cancelLateNotice(noticeId: string): Promise<void> {
  await getSupabase().rpc('cancel_late_notice', { p_notice_id: noticeId });
}

export async function cancelNonReturnFile(fileId: string): Promise<void> {
  await getSupabase().rpc('cancel_non_return_file', { p_file_id: fileId });
}
