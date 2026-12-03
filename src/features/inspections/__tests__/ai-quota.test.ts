import { checkAiQuota, recordAiCall } from '../../../../supabase/functions/_shared/ai-quota';

type Rpc = (fn: string, args: Record<string, unknown>) => Promise<{ data: unknown; error: { message: string } | null }>;
const adminWith = (rpc: Rpc, insert = jest.fn().mockResolvedValue({ error: null })) => ({ rpc, from: jest.fn(() => ({ insert })) }) as never;

describe('plafond journalier d\'appels IA (côté serveur)', () => {
  it('lit le plafond du serveur : refuse quand il est atteint', async () => {
    const rpc = jest.fn().mockResolvedValue({ data: { allowed: false, used: 60, limit: 60 }, error: null });
    await expect(checkAiQuota(adminWith(rpc), 'agence-1', 'inspection')).resolves.toEqual({ allowed: false, used: 60, limit: 60 });
    expect(rpc).toHaveBeenCalledWith('ai_quota', { p_agency_id: 'agence-1', p_kind: 'inspection' });
  });
  it('autorise quand le plafond n\'est pas atteint', async () => {
    const rpc = jest.fn().mockResolvedValue({ data: { allowed: true, used: 3, limit: 800 }, error: null });
    await expect(checkAiQuota(adminWith(rpc), 'a', 'photo_check')).resolves.toEqual({ allowed: true, used: 3, limit: 800 });
  });
  it('si le compteur est illisible (migration absente, panne) : l\'appel passe et l\'incident est journalisé', async () => {
    const log = jest.spyOn(console, 'error').mockImplementation(() => undefined);
    const rpc = jest.fn().mockResolvedValue({ data: null, error: { message: 'function ai_quota does not exist' } });
    await expect(checkAiQuota(adminWith(rpc), 'a', 'ai_lab')).resolves.toEqual({ allowed: true, used: 0, limit: 0 });
    expect(log).toHaveBeenCalled();
    log.mockRestore();
  });
  it('compte un appel (réussi ou non) avec le modèle et les tokens ; ne fait jamais échouer l\'inspection', async () => {
    const insert = jest.fn().mockResolvedValue({ error: null });
    await recordAiCall(adminWith(jest.fn(), insert), 'a', 'photo_check', true, 'gemini-x', { inputTokens: 10, outputTokens: 2 });
    expect(insert).toHaveBeenCalledWith({ agency_id: 'a', document_type: 'photo_check', ok: true, error_code: null, model: 'gemini-x', input_tokens: 10, output_tokens: 2 });
    const broken = { from: () => ({ insert: () => { throw new Error('boom'); } }) } as never;
    await expect(recordAiCall(broken, 'a', 'inspection', false, undefined, undefined, 'provider_429')).resolves.toBeUndefined();
  });
});
