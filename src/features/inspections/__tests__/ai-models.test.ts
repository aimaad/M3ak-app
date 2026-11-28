import { FALLBACK_INSPECTION_MODEL, FALLBACK_PHOTO_CHECK_MODEL, pickModel } from '../../../../supabase/functions/_shared/ai-models';

describe('modèle IA par entreprise (console d’administration), sinon secret, sinon valeur par défaut', () => {
  it('le modèle de l’entreprise passe en premier', () => {
    expect(pickModel('gemini-2.5-pro', 'gemini-2.5-flash', FALLBACK_INSPECTION_MODEL)).toEqual({ model: 'gemini-2.5-pro', source: 'agency' });
  });
  it('sans réglage : le secret du projet, puis la valeur par défaut', () => {
    expect(pickModel(null, 'gemini-2.5-flash-lite', FALLBACK_INSPECTION_MODEL)).toEqual({ model: 'gemini-2.5-flash-lite', source: 'env' });
    expect(pickModel(null, undefined, FALLBACK_PHOTO_CHECK_MODEL)).toEqual({ model: 'gemini-2.5-flash-lite', source: 'default' });
    expect(pickModel('', '', FALLBACK_INSPECTION_MODEL)).toEqual({ model: 'gemini-2.5-flash', source: 'default' });
  });
  it('un nom instable (latest, préversion) n’est jamais utilisé', () => {
    expect(pickModel('gemini-flash-latest', 'gemini-2.5-pro-preview', FALLBACK_INSPECTION_MODEL)).toEqual({ model: 'gemini-2.5-flash', source: 'default' });
    expect(pickModel(42, {}, FALLBACK_PHOTO_CHECK_MODEL).source).toBe('default');
  });
});
