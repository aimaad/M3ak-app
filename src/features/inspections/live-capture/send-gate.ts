// Où en est l'envoi des photos. L'employé n'est JAMAIS bloqué : il enchaîne les étapes pendant que les photos partent en arrière-plan ;
// l'analyse, elle, n'est lancée qu'à la fin, quand tout est envoyé (voir photo-issues.ts et l'écran de fin).
export type SendGate = 'ready' | 'sending' | 'blocked' | 'offline';

/**
 * - `ready` : tout est envoyé ;
 * - `sending` : des photos partent en arrière-plan ;
 * - `blocked` : des photos n'arrivent pas à partir (trop d'échecs) : il faut réessayer ;
 * - `offline` : pas de réseau : les photos partiront au retour du réseau.
 */
export function sendGate({ pending, blocked, online }: { pending: number; blocked: number; online: boolean | undefined }): SendGate {
  if (pending <= 0 && blocked <= 0) return 'ready';
  if (online === false) return 'offline';
  return blocked > 0 ? 'blocked' : 'sending';
}
