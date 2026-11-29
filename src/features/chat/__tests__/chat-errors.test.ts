import { ChatError, chatErrorDetail, chatErrorMessageKey, detailCode } from '../api';

jest.mock('@/lib/supabase', () => ({ getSupabase: jest.fn() }));

describe('messages d’erreur du chat', () => {
  it('distingue le quota de la clé d’une simple surcharge', () => {
    expect(chatErrorMessageKey(new ChatError('ocr_quota'))).toBe('chat.errors.quota');
    expect(chatErrorMessageKey(new ChatError('ocr_busy'))).toBe('chat.errors.busy');
    expect(chatErrorMessageKey(new Error('x'))).toBe('chat.errors.unavailable');
  });
});

describe('détail court d\'un échec du chat', () => {
  it('garde seulement le début sûr du détail (code fournisseur, étape), jamais le texte libre', () => {
    expect(detailCode('provider_404: models/gemini-x is not found')).toBe('provider_404');
    expect(detailCode('stage:chat')).toBe('stage:chat');
    expect(detailCode('Texte libre avec espaces')).toBeNull();
    expect(detailCode(undefined)).toBeNull();
  });
  it('affiché seulement pour une erreur inattendue (pas pour « occupé », « quota »…)', () => {
    expect(chatErrorDetail(new ChatError('ocr_failed', 'provider_404'))).toBe('provider_404');
    expect(chatErrorDetail(new ChatError('ocr_busy', 'provider_503'))).toBeNull();
    expect(chatErrorDetail(new Error('x'))).toBeNull();
  });
});
