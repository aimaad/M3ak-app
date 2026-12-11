import { getSupabase } from '@/lib/supabase';

export type DocumentKind = 'contract' | 'avenant' | 'receipt_payment' | 'receipt_deposit';
export const MAX_ATTEMPTS = 3;

/** Erreurs de réglage (logo absent, contrat incomplet, droit manquant) : réessayer ne sert à rien. */
const NOT_RETRYABLE = ['logo_missing', 'logo_load', 'contract_incomplete', 'pdf_missing'];
export function isRetryable(error: unknown): boolean {
  const code = (error as { code?: string; message?: string } | null)?.code ?? (error as { message?: string } | null)?.message ?? '';
  return !NOT_RETRYABLE.includes(code);
}

/**
 * Fabrique un document en réessayant seul (3 essais, courte pause entre deux). L'employé n'a rien à refaire.
 * Si tout échoue, l'échec est signalé au serveur (carte « Document à refaire » pour le responsable) puis l'erreur est relancée.
 */
export async function withDocumentRetries<T>(task: () => Promise<T>, failure: { rentalId: string; kind: DocumentKind; refId: string }, pauseMs = 800): Promise<T> {
  let last: unknown;
  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
    try {
      return await task();
    } catch (error) {
      last = error;
      if (!isRetryable(error) || attempt === MAX_ATTEMPTS) break;
      await new Promise((resolve) => setTimeout(resolve, pauseMs * attempt));
    }
  }
  if (isRetryable(last)) await reportFailure(failure, last).catch(() => undefined);
  throw last;
}

async function reportFailure(f: { rentalId: string; kind: DocumentKind; refId: string }, error: unknown): Promise<void> {
  const message = error instanceof Error ? error.message : String(error);
  await getSupabase().rpc('report_document_failure', { p_rental_id: f.rentalId, p_kind: f.kind, p_ref_id: f.refId, p_error: message });
}

/** Contrat : le PDF n'est pas enregistré dans rental_documents, on efface donc l'échec à la main une fois refait. */
export async function clearFailure(kind: DocumentKind, refId: string): Promise<void> {
  await getSupabase().rpc('resolve_document_failure', { p_kind: kind, p_ref_id: refId });
}

export type DocumentFailure = { id: string; rentalId: string; kind: DocumentKind; refId: string };
export async function listDocumentFailures(): Promise<DocumentFailure[]> {
  const { data, error } = await getSupabase().from('document_failures').select('id, rental_id, kind, ref_id').order('created_at', { ascending: true });
  if (error) throw error;
  return ((data ?? []) as { id: string; rental_id: string; kind: DocumentKind; ref_id: string }[]).map((r) => ({ id: r.id, rentalId: r.rental_id, kind: r.kind, refId: r.ref_id }));
}
