// Pourquoi l'IA n'a-t-elle pas reconnu la photo ? Traduit la réponse (ou l'absence de réponse) de la fonction `validate-photo` en une cause simple. Logique pure.
export type AiDiagnosis = 'ok' | 'ocr_not_configured' | 'ocr_disabled' | 'ai_busy' | 'ai_unavailable' | 'invalid_response' | 'access_expired' | 'file_missing' | 'network' | 'not_deployed' | 'unknown';

type InvokeError = { name?: string; context?: { status?: number } } | null | undefined;

/** `error` : erreur de l'appel de fonction (réseau, fonction absente…) ; `data` : réponse JSON de la fonction. */
export function diagnoseResponse(error: InvokeError, data: unknown): AiDiagnosis {
  if (error) {
    if (error.context?.status === 404) return 'not_deployed';
    if (error.name === 'FunctionsFetchError') return 'network';
    // La fonction a répondu par une erreur : si le corps est lisible on l'utilise, sinon cause inconnue.
    return data && typeof data === 'object' ? diagnoseResponse(null, data) : 'unknown';
  }
  const r = (data && typeof data === 'object' ? data : {}) as { ok?: boolean; error?: string; detail?: string };
  if (r.ok === true) return 'ok';
  if (r.error === 'ai_unavailable') {
    if (r.detail === 'ocr_not_configured' || r.detail === 'ocr_disabled' || r.detail === 'invalid_response') return r.detail;
    return 'ai_unavailable';
  }
  if (r.error === 'ai_busy' || r.error === 'access_expired' || r.error === 'file_missing') return r.error;
  return 'unknown';
}
