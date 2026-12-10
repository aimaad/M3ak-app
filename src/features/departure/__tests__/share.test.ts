/* eslint-disable import/first -- les « jest.mock » doivent précéder les imports */
const mockInvoke = jest.fn();
jest.mock('@/lib/supabase', () => ({ getSupabase: () => ({ functions: { invoke: (...a: unknown[]) => mockInvoke(...a) } }) }));

import { createContractLink, ShareError, shareErrorKey } from '../share';

describe('envoi du contrat au client : la cause exacte de l\'échec', () => {
  beforeEach(() => mockInvoke.mockReset());

  it('lien créé', async () => {
    mockInvoke.mockResolvedValue({ data: { ok: true, url: 'https://x/l', sha256: 'abc', expiresAt: '2026-12-01' }, error: null });
    await expect(createContractLink('c1')).resolves.toEqual({ url: 'https://x/l', sha256: 'abc', expiresAt: '2026-12-01', canOpen: true });
  });
  it('sans le droit de voir les montants : le serveur dit canOpen = false (envoi seulement, jamais ouvert dans l\'app)', async () => {
    mockInvoke.mockResolvedValue({ data: { ok: true, canOpen: false, url: 'https://x/l', sha256: 'abc', expiresAt: '2026-12-01' }, error: null });
    await expect(createContractLink('c1')).resolves.toMatchObject({ canOpen: false });
  });
  it('erreur HTTP de la fonction : le code du corps est lu (avant : tout devenait « link_failed »)', async () => {
    mockInvoke.mockResolvedValue({ data: null, error: { name: 'FunctionsHttpError', context: { status: 409, json: async () => ({ ok: false, error: 'pdf_missing' }) } } });
    await expect(createContractLink('c1')).rejects.toMatchObject({ code: 'pdf_missing' });
  });
  it('fonction non déployée (404), pas de réseau, corps illisible', async () => {
    mockInvoke.mockResolvedValue({ data: null, error: { name: 'FunctionsHttpError', context: { status: 404, json: async () => { throw new Error('x'); } } } });
    await expect(createContractLink('c1')).rejects.toMatchObject({ code: 'function_not_deployed' });
    mockInvoke.mockResolvedValue({ data: null, error: { name: 'FunctionsFetchError' } });
    await expect(createContractLink('c1')).rejects.toMatchObject({ code: 'network' });
    mockInvoke.mockResolvedValue({ data: null, error: { name: 'FunctionsHttpError', context: { status: 500, json: async () => ({}) } } });
    await expect(createContractLink('c1')).rejects.toMatchObject({ code: 'link_failed' });
  });
  it('message à afficher : logo manquant ou illisible (cause la plus fréquente), erreurs connues, inconnues', () => {
    expect(shareErrorKey(new ShareError('logo_missing'))).toBe('contract.logoMissingPdf');
    expect(shareErrorKey(new ShareError('logo_load'))).toBe('contract.logoLoadError');
    expect(shareErrorKey(new ShareError('pdf_missing'))).toBe('departure.started.shareErrors.pdf_missing');
    expect(shareErrorKey(new ShareError('function_not_deployed'))).toBe('departure.started.shareErrors.function_not_deployed');
    expect(shareErrorKey(new Error('bizarre'))).toBe('departure.started.shareErrors.unknown');
    expect(shareErrorKey('rien')).toBe('departure.started.shareErrors.unknown');
  });
});
