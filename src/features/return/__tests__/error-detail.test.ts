import { errorDetail } from '../error-detail';

describe('cause courte d\'une erreur', () => {
  it('lit le message d\'une Error ou d\'une erreur Supabase (objet avec message)', () => {
    expect(errorDetail(new Error('http_404'))).toBe('http_404');
    expect(errorDetail({ message: 'return_inspection_required', code: 'P0001' })).toBe('return_inspection_required');
  });
  it('reste court et sans retour à la ligne ; inconnu si rien', () => {
    expect(errorDetail(new Error(`a\n\nb ${'x'.repeat(200)}`))).toHaveLength(90);
    expect(errorDetail(new Error(`a\n\nb`))).toBe('a b');
    expect(errorDetail(undefined)).toBe('unknown');
    expect(errorDetail('')).toBe('unknown');
  });
});
