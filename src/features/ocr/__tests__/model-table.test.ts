import { DEFAULT_MODELS, isModelName, LATEST_ALIAS, modelsFor } from '../../../../supabase/functions/_shared/model-table';

describe('table des modèles Gemini', () => {
  it('par défaut : principal, secours, alias', () => {
    expect(modelsFor('full')).toEqual([DEFAULT_MODELS.full.primary, DEFAULT_MODELS.full.fallback, LATEST_ALIAS]);
    expect(modelsFor('light')[0]).toBe('gemini-2.5-flash-lite');
    expect(modelsFor('light')[1]).toBe('gemini-2.5-flash');
  });
  it('les réglages AI_MODEL_* remplacent les noms sans changer le code', () => {
    expect(modelsFor('full', { AI_MODEL_FULL: 'gemini-3-flash', AI_MODEL_FULL_FALLBACK: 'gemini-3-flash-lite' })).toEqual(['gemini-3-flash', 'gemini-3-flash-lite', LATEST_ALIAS]);
    expect(modelsFor('light', { AI_MODEL_LIGHT: ' gemini-3-flash-lite ' })[0]).toBe('gemini-3-flash-lite');
  });
  it('un réglage invalide est ignoré (jamais un autre fournisseur, jamais un nom douteux)', () => {
    expect(modelsFor('full', { AI_MODEL_FULL: 'gpt-4o', AI_MODEL_FULL_FALLBACK: 'gemini-2.5-flash/../x' })).toEqual(modelsFor('full'));
    expect(isModelName('')).toBe(false);
    expect(isModelName('gemini-2.5-flash')).toBe(true);
  });
  it('pas de doublon (principal identique au secours)', () => {
    expect(modelsFor('full', { AI_MODEL_FULL: 'gemini-2.5-flash-lite' })).toEqual(['gemini-2.5-flash-lite', LATEST_ALIAS]);
  });
});
