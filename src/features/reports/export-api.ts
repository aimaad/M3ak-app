import { getSupabase } from '@/lib/supabase';

import type { ExportKind } from './export-model';

export type ContractsExport = { url: string; fileName: string; files: number; listed: number; missing: number; bytes: number; expiresAt: string };

export class ExportError extends Error {
  constructor(public code: string) {
    super(code);
    this.name = 'ExportError';
  }
}

/** Lit le code d'erreur de la fonction serveur, même quand elle répond par une erreur HTTP (le corps est alors dans `error.context`). */
async function errorCode(error: unknown, data: unknown): Promise<string> {
  const direct = (data as { error?: string } | null)?.error;
  if (typeof direct === 'string') return direct;
  const context = (error as { context?: { status?: number; json?: () => Promise<unknown> } } | null)?.context;
  const body = context?.json ? ((await context.json().catch(() => null)) as { error?: string } | null) : null;
  if (typeof body?.error === 'string') return body.error;
  if (context?.status === 404) return 'function_not_deployed';
  if ((error as { name?: string } | null)?.name === 'FunctionsFetchError') return 'network';
  return 'export_failed';
}

/** Demande au serveur le ZIP des PDF déjà stockés (contrats, avenants, reçus) de la période : lien signé d'une heure. Les droits sont contrôlés côté serveur. */
export async function requestContractsExport(args: { agencyId: string; from: Date; to: Date; kinds: ExportKind[] }): Promise<ContractsExport> {
  const { data, error } = await getSupabase().functions.invoke('export-contracts', { body: { agencyId: args.agencyId, from: args.from.toISOString(), to: args.to.toISOString(), kinds: args.kinds } });
  const d = data as ({ ok?: boolean } & Partial<ContractsExport>) | null;
  if (error || !d || d.ok !== true || !d.url) throw new ExportError(await errorCode(error, data));
  return { url: d.url, fileName: d.fileName ?? 'contrats.zip', files: d.files ?? 0, listed: d.listed ?? 0, missing: d.missing ?? 0, bytes: d.bytes ?? 0, expiresAt: d.expiresAt ?? '' };
}
