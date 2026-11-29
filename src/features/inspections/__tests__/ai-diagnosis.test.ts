import { diagnoseResponse, modelOf } from '../ai-diagnosis';

describe('pourquoi l\'IA n\'a pas reconnu la photo', () => {
  it('l\'IA a répondu : tout va bien', () => {
    expect(diagnoseResponse(null, { ok: true, validation: 'valide', detectedFace: 'avant' })).toBe('ok');
  });
  it('clé absente, analyse désactivée, réponse invalide : causes précises', () => {
    expect(diagnoseResponse(null, { ok: false, error: 'ai_unavailable', detail: 'ocr_not_configured' })).toBe('ocr_not_configured');
    expect(diagnoseResponse(null, { ok: false, error: 'ai_unavailable', detail: 'ocr_disabled' })).toBe('ocr_disabled');
    expect(diagnoseResponse(null, { ok: false, error: 'ai_unavailable', detail: 'invalid_response' })).toBe('invalid_response');
  });
  it('IA indisponible sans détail (clé invalide, quota, modèle) ; IA saturée ; accès expiré ; fichier pas encore reçu', () => {
    expect(diagnoseResponse(null, { ok: false, error: 'ai_unavailable' })).toBe('ai_unavailable');
    expect(diagnoseResponse(null, { ok: false, error: 'ai_busy' })).toBe('ai_busy');
    expect(diagnoseResponse(null, { ok: false, error: 'access_expired' })).toBe('access_expired');
    expect(diagnoseResponse(null, { ok: false, error: 'file_missing' })).toBe('file_missing');
  });
  it('fonction absente du serveur (404) et pas de réseau', () => {
    expect(diagnoseResponse({ name: 'FunctionsHttpError', context: { status: 404 } }, null)).toBe('not_deployed');
    expect(diagnoseResponse({ name: 'FunctionsFetchError' }, null)).toBe('network');
  });
  it('erreur de la fonction avec un corps lisible : on lit le corps ; sinon cause inconnue', () => {
    expect(diagnoseResponse({ name: 'FunctionsHttpError', context: { status: 500 } }, { error: 'ai_busy' })).toBe('ai_busy');
    expect(diagnoseResponse({ name: 'FunctionsHttpError', context: { status: 500 } }, null)).toBe('unknown');
    expect(diagnoseResponse(null, null)).toBe('unknown');
    expect(diagnoseResponse(null, { ok: false, error: 'invalid_request' })).toBe('unknown');
  });
  it('modèle retiré par Google (404) ou clé refusée : causes précises, avec le nom du modèle', () => {
    expect(diagnoseResponse(null, { ok: false, error: 'ai_unavailable', detail: 'model_unavailable', model: 'gemini-2.5-flash-lite' })).toBe('model_unavailable');
    expect(diagnoseResponse(null, { ok: false, error: 'ai_unavailable', detail: 'key_rejected' })).toBe('key_rejected');
    expect(modelOf({ model: 'gemini-2.5-flash-lite' })).toBe('gemini-2.5-flash-lite');
    expect(modelOf({})).toBeNull();
    expect(modelOf(null)).toBeNull();
  });
});
