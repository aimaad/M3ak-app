// Plafond journalier d'appels IA par agence (migration 0123) : contrôlé par le SERVEUR avant chaque appel à Google, valeurs réglées dans la console admin.
// Fenêtre glissante de 24 h. En cas de souci technique pour LIRE le compteur, l'appel passe (la disponibilité de l'inspection prime) et l'incident est journalisé.

/** Ce dont on a besoin du client « service » (type minimal : ce fichier reste testable sans les modules Deno). */
export type QuotaAdmin = {
  rpc: (fn: string, args: Record<string, unknown>) => PromiseLike<{ data: unknown; error: { message: string } | null }>;
  from: (table: string) => { insert: (row: Record<string, unknown>) => PromiseLike<unknown> };
};

export type AiKind = 'photo_check' | 'inspection' | 'ai_lab';
export type AiQuota = { allowed: boolean; used: number; limit: number };

export async function checkAiQuota(admin: QuotaAdmin, agencyId: string, kind: AiKind): Promise<AiQuota> {
  try {
    const { data, error } = await admin.rpc('ai_quota', { p_agency_id: agencyId, p_kind: kind });
    if (error || !data || typeof data !== 'object') throw new Error(error?.message ?? 'no_data');
    const q = data as { allowed?: unknown; used?: unknown; limit?: unknown };
    return { allowed: q.allowed !== false, used: Number(q.used) || 0, limit: Number(q.limit) || 0 };
  } catch (error) {
    console.error('Plafond IA : lecture impossible', kind, error instanceof Error ? error.message.slice(0, 100) : 'unknown');
    return { allowed: true, used: 0, limit: 0 };
  }
}

/** Compte UN appel à l'IA (réussi ou non : un échec a aussi coûté un appel). Silencieux : ne doit jamais faire échouer l'inspection. */
export async function recordAiCall(admin: QuotaAdmin, agencyId: string, kind: AiKind, ok: boolean, model?: string, usage?: { inputTokens: number; outputTokens: number }, errorCode?: string): Promise<void> {
  try {
    await admin.from('ocr_usage_events').insert({
      agency_id: agencyId, document_type: kind, ok, error_code: errorCode ?? null, model: model ?? null,
      input_tokens: usage?.inputTokens ?? 0, output_tokens: usage?.outputTokens ?? 0,
    });
  } catch {
    // volontairement silencieux
  }
}
