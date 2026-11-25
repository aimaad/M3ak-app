import { getSupabase } from '@/lib/supabase';

export type ContractLink = { url: string; sha256: string; expiresAt: string };

/** Lien signé de 7 jours vers le PDF du contrat (et carte des dommages). La première fois, le serveur scelle le PDF avec son SHA-256. */
export async function createContractLink(contractId: string): Promise<ContractLink> {
  const { data, error } = await getSupabase().functions.invoke('contract-link', { body: { contractId } });
  const d = data as { ok?: boolean; error?: string; url?: string; sha256?: string; expiresAt?: string } | null;
  if (error || !d || d.ok !== true || !d.url) throw new Error(d?.error ?? 'link_failed');
  return { url: d.url, sha256: d.sha256 as string, expiresAt: d.expiresAt as string };
}
