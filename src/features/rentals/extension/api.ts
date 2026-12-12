import { ShareError } from '@/features/departure/share';
import { uploadFile } from '@/features/storage/api';
import { getSupabase } from '@/lib/supabase';

import { avenantFromRow, previewFromRpc, type Avenant, type ExtensionMode, type ExtensionPreview, type PayWhen } from './model';

export const RENTAL_DOCUMENTS_BUCKET = 'rental-documents';

/** Disponibilité de la voiture et prix de la prolongation : TOUT est calculé par le serveur. */
/** `forClient` : écran tendu au client (mode client) — il doit voir le prix avant de signer, même si l'employé n'a pas le droit de le voir. */
export async function fetchExtensionPreview(rentalId: string, newEndIso: string, forClient = false): Promise<ExtensionPreview> {
  const { data, error } = await getSupabase().rpc('extension_preview', { p_rental_id: rentalId, p_new_end: newEndIso, p_for_client: forClient });
  if (error) throw error;
  return previewFromRpc(data);
}

export async function extendRental(args: { rentalId: string; newEndIso: string; mode: ExtensionMode; pay: PayWhen; signaturePath: string | null }): Promise<{ avenantId: string; numero: number }> {
  const { data, error } = await getSupabase().rpc('extend_rental', { p_rental_id: args.rentalId, p_new_end: args.newEndIso, p_mode: args.mode, p_pay_when: args.pay, p_signature_path: args.signaturePath });
  if (error) throw error;
  const d = data as { avenant_id: string; numero: number };
  return { avenantId: d.avenant_id, numero: d.numero };
}

export async function listAvenants(rentalId: string): Promise<Avenant[]> {
  const { data, error } = await getSupabase().from('avenants_v').select('*').eq('rental_id', rentalId).order('numero', { ascending: true });
  if (error) throw error;
  return ((data ?? []) as Record<string, unknown>[]).map(avenantFromRow);
}

export async function signAvenantAtReturn(avenantId: string, signaturePath: string): Promise<void> {
  const { error } = await getSupabase().rpc('sign_avenant_at_return', { p_avenant_id: avenantId, p_signature_path: signaturePath });
  if (error) throw error;
}

export type RentalDocumentKind = 'avenant' | 'receipt_payment' | 'receipt_deposit' | 'notice' | 'file_cover';
export type RentalDocument = { id: string; rentalId: string; kind: RentalDocumentKind; refId: string; version: number; createdAt: string };

export async function listRentalDocuments(rentalId: string): Promise<RentalDocument[]> {
  const { data, error } = await getSupabase().from('rental_documents').select('id, rental_id, kind, ref_id, version, created_at').eq('rental_id', rentalId).order('created_at', { ascending: true });
  if (error) throw error;
  return ((data ?? []) as { id: string; rental_id: string; kind: RentalDocumentKind; ref_id: string; version: number; created_at: string }[]).map((r) => ({ id: r.id, rentalId: r.rental_id, kind: r.kind, refId: r.ref_id, version: r.version, createdAt: r.created_at }));
}

/** Dépose le PDF puis l'enregistre (le serveur vérifie que la référence appartient bien à la location). */
export async function uploadRentalDocument(args: { agencyId: string; rentalId: string; kind: RentalDocumentKind; refId: string; localUri: string; label: string; supersede?: boolean }): Promise<string> {
  const path = `${args.agencyId}/${args.rentalId}/${args.label}-${Date.now()}.pdf`;
  await uploadFile(RENTAL_DOCUMENTS_BUCKET, path, args.localUri, 'application/pdf');
  const { data, error } = await getSupabase().rpc('register_rental_document', { p_rental_id: args.rentalId, p_kind: args.kind, p_ref_id: args.refId, p_path: path, p_supersede: args.supersede === true });
  if (error) throw error;
  return data as string;
}

export type DocumentLink = { url: string; sha256: string; expiresAt: string; canOpen: boolean };

/** Lien signé de 48 h (le serveur scelle le PDF à la première ouverture). `canOpen` faux : le PDF contient des montants que l'on n'a pas le droit de voir. */
export async function createDocumentLink(documentId: string): Promise<DocumentLink> {
  const { data, error } = await getSupabase().functions.invoke('document-link', { body: { documentId } });
  const d = data as { ok?: boolean; error?: string; url?: string; sha256?: string; expiresAt?: string; canOpen?: boolean } | null;
  if (error || !d || d.ok !== true || !d.url) {
    const code = d?.error ?? ((error as { context?: { status?: number } } | null)?.context?.status === 404 ? 'function_not_deployed' : 'link_failed');
    throw new ShareError(code);
  }
  return { url: d.url, sha256: d.sha256 as string, expiresAt: d.expiresAt as string, canOpen: d.canOpen !== false };
}

/** Avenant complet (avec le prix) pour fabriquer son PDF : réservé à qui voit les montants, ou à son créateur tant que le PDF n'est pas déposé. */
export async function fetchAvenantForDocument(avenantId: string): Promise<Avenant> {
  const { data, error } = await getSupabase().rpc('avenant_for_document', { p_avenant_id: avenantId });
  if (error) throw error;
  const r = data as Record<string, unknown>;
  return avenantFromRow({ ...r, amounts_visible: true, created_by_first_name: null });
}
