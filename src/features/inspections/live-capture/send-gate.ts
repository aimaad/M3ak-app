// On ne passe à la page suivante que lorsque toutes les photos sont ENVOYÉES. Sans réseau, l'employé peut continuer (les photos partiront au retour du réseau).
export type SendGate = 'ready' | 'sending' | 'blocked' | 'offline';

/**
 * - `ready` : tout est envoyé : on peut continuer ;
 * - `sending` : des photos sont encore en route : on attend ;
 * - `blocked` : des photos n'arrivent pas à partir (trop d'échecs) : il faut réessayer ;
 * - `offline` : pas de réseau : on peut continuer, avec un rappel.
 */
export function sendGate({ pending, blocked, online }: { pending: number; blocked: number; online: boolean | undefined }): SendGate {
  if (pending <= 0 && blocked <= 0) return 'ready';
  if (online === false) return 'offline';
  return blocked > 0 ? 'blocked' : 'sending';
}

export const canContinue = (gate: SendGate): boolean => gate === 'ready' || gate === 'offline';
