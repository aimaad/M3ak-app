// Retour : retenue sur la caution (calculée par le serveur), comparaison avant/après, validation.
import { asFace } from '../../../supabase/functions/_shared/inspection-v2';
import { getSignedUrl } from '@/features/storage/api';
import { getSupabase } from '@/lib/supabase';

import type { SettlementLineKind } from './flow';

export type SettlementLine = {
  id: string; kind: SettlementLineKind; label: string; basis: string | null; findingId: string | null; amount: number;
  adjustedFrom: number | null; adjustReason: string | null; adjustReasonCode: string | null; removed: boolean; removedReasonCode: string | null; enabled: boolean; uncertain: boolean; enabledReason: string | null;
};
export type Settlement = {
  id: string; depositId: string | null; totalRetained: number; totalReturned: number; amountDue: number; departureMissing: boolean;
  validatedAt: string | null; clientSignedAt: string | null; lines: SettlementLine[];
};

const num = (v: unknown) => Number(v ?? 0);

/** La retenue de la location (propriétaire et responsable seulement : la base la refuse aux employés). Null si elle n'est pas encore calculée. */
export async function getSettlement(rentalId: string): Promise<Settlement | null> {
  const supabase = getSupabase();
  const { data: s, error } = await supabase.from('deposit_settlements').select('*').eq('rental_id', rentalId).maybeSingle();
  if (error) throw error;
  if (!s) return null;
  const row = s as Record<string, unknown>;
  const { data: lines, error: linesError } = await supabase.from('deposit_settlement_lines').select('*').eq('settlement_id', row.id as string).order('created_at');
  if (linesError) throw linesError;
  return {
    id: row.id as string, depositId: (row.deposit_id as string | null) ?? null, totalRetained: num(row.total_retained), totalReturned: num(row.total_returned), amountDue: num(row.amount_due),
    departureMissing: row.departure_missing === true, validatedAt: (row.validated_at as string | null) ?? null, clientSignedAt: (row.client_signed_at as string | null) ?? null,
    lines: ((lines ?? []) as Record<string, unknown>[]).map((l) => ({
      id: l.id as string, kind: l.kind as SettlementLineKind, label: (l.label as string) ?? '', basis: (l.basis as string | null) ?? null, findingId: (l.finding_id as string | null) ?? null,
      amount: num(l.amount), adjustedFrom: l.adjusted_from == null ? null : num(l.adjusted_from), adjustReason: (l.adjust_reason as string | null) ?? null, adjustReasonCode: (l.adjust_reason_code as string | null) ?? null, removed: l.removed === true, removedReasonCode: (l.removed_reason_code as string | null) ?? null,
      enabled: l.enabled !== false, uncertain: l.uncertain === true, enabledReason: (l.enabled_reason as string | null) ?? null,
    })),
  };
}

export async function computeSettlement(rentalId: string, reset = false): Promise<string> {
  const { data, error } = await getSupabase().rpc('compute_deposit_settlement', { p_rental_id: rentalId, p_reset: reset });
  if (error) throw error;
  return data as string;
}
/** Une action sur une ligne de la retenue : accepter (rend le montant calculé), modifier (jamais au-dessus), retirer, remettre. Raison obligatoire pour modifier et retirer (contrôlée par le serveur). */
export type LineAction = { action: 'accept' | 'adjust' | 'remove' | 'restore'; amount?: number; reasonCode?: string | null; reasonText?: string };
export async function lineAction(lineId: string, input: LineAction): Promise<void> {
  const { error } = await getSupabase().rpc('settlement_line_action', { p_line_id: lineId, p_action: input.action, p_amount: input.amount ?? null, p_reason_code: input.reasonCode ?? null, p_reason_text: input.reasonText?.trim() || null });
  if (error) throw error;
}
export async function signSettlement(settlementId: string, path: string, sha256: string): Promise<void> {
  const { error } = await getSupabase().rpc('sign_settlement', { p_settlement_id: settlementId, p_signature_path: path, p_signature_sha256: sha256 });
  if (error) throw error;
}
export async function validateSettlement(settlementId: string): Promise<void> {
  const { error } = await getSupabase().rpc('validate_settlement', { p_settlement_id: settlementId });
  if (error) throw error;
}

export type BeforeAfter = { before: { url: string; at: string } | null; after: { url: string; at: string } | null };

/** Photo « après » (celle de la détection) et photo « avant » de la MÊME face à l'inspection de départ, avec les heures du serveur. */
export async function loadBeforeAfter(afterPhotoId: string | null, departInspectionId: string | null): Promise<BeforeAfter> {
  const supabase = getSupabase();
  if (!afterPhotoId) return { before: null, after: null };
  const { data: a } = await supabase.from('inspection_v2_photos').select('url, storage_bucket, server_time, angle, kind, detected_face').eq('id', afterPhotoId).maybeSingle();
  if (!a) return { before: null, after: null };
  const after = a as { url: string; storage_bucket: string; server_time: string; angle: string; kind: string; detected_face: string | null };
  const afterUrl = await getSignedUrl(after.storage_bucket, after.url).catch(() => null);
  let before: BeforeAfter['before'] = null;
  if (departInspectionId) {
    const face = asFace(after.detected_face) ?? asFace(after.angle);
    const { data: candidates } = await supabase.from('inspection_v2_photos').select('url, storage_bucket, server_time, angle, kind, detected_face, sharpness').eq('inspection_id', departInspectionId).eq('kind', 'face').neq('validation', 'refusee');
    const same = ((candidates ?? []) as { url: string; storage_bucket: string; server_time: string; angle: string; detected_face: string | null; sharpness: number | null }[])
      .filter((p) => (asFace(p.detected_face) ?? asFace(p.angle)) === face)
      .sort((x, y) => (y.sharpness ?? 0) - (x.sharpness ?? 0));
    const pick = same[0];
    if (pick) {
      const url = await getSignedUrl(pick.storage_bucket, pick.url).catch(() => null);
      if (url) before = { url, at: pick.server_time };
    }
  }
  return { before, after: afterUrl ? { url: afterUrl, at: after.server_time } : null };
}

export async function setSettlementReport(settlementId: string, path: string): Promise<void> {
  const { error } = await getSupabase().rpc('set_settlement_report', { p_settlement_id: settlementId, p_path: path });
  if (error) throw error;
}

export type ReportLink = { url: string; sha256: string; expiresAt: string };
/** Lien signé de 7 jours vers le rapport ; la première fois, le serveur scelle le PDF avec son SHA-256. */
export async function createReportLink(settlementId: string): Promise<ReportLink> {
  const { data, error } = await getSupabase().functions.invoke('settlement-report-link', { body: { settlementId } });
  const d = data as { ok?: boolean; error?: string; url?: string; sha256?: string; expiresAt?: string } | null;
  if (error || !d || d.ok !== true || !d.url) throw new Error(d?.error ?? 'link_failed');
  return { url: d.url, sha256: d.sha256 as string, expiresAt: d.expiresAt as string };
}
