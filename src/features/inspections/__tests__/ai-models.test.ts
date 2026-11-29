import { chooseDefaultModel, clearModelDiscoveryCache, FALLBACK_INSPECTION_MODEL, FALLBACK_PHOTO_CHECK_MODEL, pickModel, resolveDefaultModel } from '../../../../supabase/functions/_shared/ai-models';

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

describe('modèle de secours choisi automatiquement parmi ceux de la clé', () => {
  const listed = ['models/gemini-2.5-flash', 'models/gemini-3-flash', 'models/gemini-3.5-flash-lite', 'models/gemini-3-flash-preview', 'models/gemini-flash-latest', 'models/gemini-2.5-flash-image', 'models/gemini-3.5-pro', 'models/gemini-3.5-flash-lite-001'];
  it('le plus récent modèle stable de la famille demandée', () => {
    expect(chooseDefaultModel(listed, 'flash-lite', 'gemini-2.5-flash-lite')).toBe('gemini-3.5-flash-lite');
    expect(chooseDefaultModel(listed, 'flash', 'gemini-2.5-flash')).toBe('gemini-3-flash');
  });
  it('compare les versions comme des nombres (3.5 avant 3, 10 avant 9)', () => {
    expect(chooseDefaultModel(['gemini-9-flash', 'gemini-10-flash', 'gemini-3.5-flash'], 'flash', 'x')).toBe('gemini-10-flash');
  });
  it('ignore préversions, alias « latest » et modèles spécialisés ; « flash » ne prend jamais un « flash-lite »', () => {
    expect(chooseDefaultModel(['gemini-4-flash-preview', 'gemini-flash-latest', 'gemini-4-flash-image'], 'flash', 'secours')).toBe('secours');
    expect(chooseDefaultModel(['gemini-4-flash-lite'], 'flash', 'secours')).toBe('secours');
  });
  it('liste vide ou sans modèle de la famille : valeur de secours', () => {
    expect(chooseDefaultModel([], 'flash-lite', 'gemini-2.5-flash-lite')).toBe('gemini-2.5-flash-lite');
    expect(chooseDefaultModel(['gemini-3.5-pro'], 'flash-lite', 'gemini-2.5-flash-lite')).toBe('gemini-2.5-flash-lite');
  });
  it('à version égale, le nom sans suffixe numérique passe avant « -001 »', () => {
    expect(chooseDefaultModel(['gemini-3-flash-001', 'gemini-3-flash'], 'flash', 'x')).toBe('gemini-3-flash');
  });
  it('la liste de Google est demandée une seule fois (mémoire de 10 minutes), puis de nouveau', async () => {
    clearModelDiscoveryCache();
    const list = jest.fn().mockResolvedValue(listed);
    expect(await resolveDefaultModel('cle-test-0001', 'flash-lite', 'secours', list, 1000)).toBe('gemini-3.5-flash-lite');
    expect(await resolveDefaultModel('cle-test-0001', 'flash-lite', 'secours', list, 5000)).toBe('gemini-3.5-flash-lite');
    expect(list).toHaveBeenCalledTimes(1);
    await resolveDefaultModel('cle-test-0001', 'flash-lite', 'secours', list, 1000 + 11 * 60 * 1000);
    expect(list).toHaveBeenCalledTimes(2);
  });
  it('liste impossible à lire (erreur réseau, clé refusée) : valeur de secours, jamais d\'erreur, rien en mémoire', async () => {
    clearModelDiscoveryCache();
    const list = jest.fn().mockRejectedValue(new Error('réseau'));
    expect(await resolveDefaultModel('cle-test-0002', 'flash', 'gemini-2.5-flash', list, 1000)).toBe('gemini-2.5-flash');
    expect(await resolveDefaultModel('cle-test-0002', 'flash', 'gemini-2.5-flash', list, 1001)).toBe('gemini-2.5-flash');
    expect(list).toHaveBeenCalledTimes(2);
  });
});
