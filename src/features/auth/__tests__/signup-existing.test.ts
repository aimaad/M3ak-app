import { friendlyErrorKey } from '@/lib/user-errors';

import { signUpWithEmail } from '../api';

const mockSignUp = jest.fn();
jest.mock('@/lib/supabase', () => ({
  getSupabase: () => ({ auth: { signUp: (...a: unknown[]) => mockSignUp(...a) } }),
  setCurrentAgencyId: jest.fn(),
}));
jest.mock('@/features/ocr/cached-scan', () => ({ clearDeviceScanCache: jest.fn() }));

const NAME = { prenom: 'Salma', nom: 'Alaoui' };

describe('création de compte : adresse déjà inscrite', () => {
  beforeEach(() => mockSignUp.mockReset());

  it('une nouvelle adresse passe à l\'étape du code (pas de session tant que non confirmée)', async () => {
    mockSignUp.mockResolvedValue({ data: { user: { identities: [{ id: '1' }] }, session: null }, error: null });
    await expect(signUpWithEmail('nouveau@exemple.ma', 'secret12', NAME)).resolves.toBe(false);
  });

  it('une adresse qui a déjà un compte est refusée avec un message clair, au lieu d\'attendre un code qui ne viendra jamais', async () => {
    mockSignUp.mockResolvedValue({ data: { user: { identities: [] }, session: null }, error: null });
    const error = await signUpWithEmail('existant@exemple.ma', 'secret12', NAME).catch((e: unknown) => e);
    expect(friendlyErrorKey(error)).toBe('errors.alreadyRegistered');
  });

  it('confirmation désactivée : la session ouverte est renvoyée', async () => {
    mockSignUp.mockResolvedValue({ data: { user: { identities: [{ id: '1' }] }, session: { access_token: 'x' } }, error: null });
    await expect(signUpWithEmail('a@b.ma', 'secret12', NAME)).resolves.toBe(true);
  });
});
