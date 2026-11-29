/** Cause courte d'une erreur (code du serveur ou message), pour l'afficher à côté du message général : « (étape : cause) ». Jamais de donnée personnelle. */
export function errorDetail(error: unknown): string {
  const message = error instanceof Error ? error.message : typeof error === 'object' && error !== null && 'message' in error ? String((error as { message: unknown }).message) : '';
  return message.replace(/\s+/g, ' ').trim().slice(0, 90) || 'unknown';
}
