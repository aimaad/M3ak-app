import { getSupabase } from '@/lib/supabase';

/** `canOpen` faux : le PDF contient des montants que cet utilisateur ne peut pas voir ; l'app l'envoie au client mais ne l'ouvre pas. */
export type ContractLink = { url: string; sha256: string; expiresAt: string; canOpen: boolean };

/** Erreur d'envoi du contrat avec un CODE précis (jamais un message vague) : voir `shareErrorKey`. */
export class ShareError extends Error {
  constructor(public code: string) {
    super(code);
    this.name = 'ShareError';
  }
}

/** Lit le code d'erreur renvoyé par la fonction serveur, même quand elle répond par une erreur HTTP (le corps est alors dans `error.context`). */
export async function errorCode(error: unknown, data: unknown): Promise<string> {
  const direct = (data as { error?: string } | null)?.error;
  if (typeof direct === 'string') return direct;
  const context = (error as { context?: { status?: number; json?: () => Promise<unknown> } } | null)?.context;
  const body = context?.json ? ((await context.json().catch(() => null)) as { error?: string; code?: string; message?: string } | null) : null;
  if (typeof body?.error === 'string') return body.error;
  // Seule la passerelle Supabase répond « fonction introuvable » (code NOT_FOUND) : un autre 404 vient de la fonction elle-même (contrat introuvable).
  if (context?.status === 404) return !body || body.code === 'NOT_FOUND' || /function was not found/i.test(body.message ?? '') ? 'function_not_deployed' : 'not_found';
  if ((error as { name?: string } | null)?.name === 'FunctionsFetchError') return 'network';
  return 'link_failed';
}

/** Lien signé de 48 heures vers le PDF du contrat (et carte des dommages). La première fois, le serveur scelle le PDF avec son SHA-256. */
export async function createContractLink(contractId: string): Promise<ContractLink> {
  const { data, error } = await getSupabase().functions.invoke('contract-link', { body: { contractId } });
  const d = data as { ok?: boolean; error?: string; url?: string; sha256?: string; expiresAt?: string; canOpen?: boolean } | null;
  if (error || !d || d.ok !== true || !d.url) throw new ShareError(await errorCode(error, data));
  return { url: d.url, sha256: d.sha256 as string, expiresAt: d.expiresAt as string, canOpen: d.canOpen !== false };
}

const KNOWN = ['logo_missing', 'logo_load', 'contract_incomplete', 'pdf_generation_failed', 'pdf_upload_failed', 'pdf_missing', 'pdf_invalid', 'pdf_tampered', 'contract_not_signed', 'seal_failed', 'function_not_deployed', 'network', 'not_found', 'link_failed'];

/** Clé de traduction du message à montrer pour une erreur d'envoi du contrat (la cause exacte, pas « réessayez » à l'aveugle). */
export function shareErrorKey(error: unknown): string {
  const code = error instanceof ShareError ? error.code : error instanceof Error ? error.message : '';
  if (code === 'logo_missing') return 'contract.logoMissingPdf';
  if (code === 'logo_load') return 'contract.logoLoadError';
  return KNOWN.includes(code) ? `departure.started.shareErrors.${code}` : 'departure.started.shareErrors.unknown';
}
