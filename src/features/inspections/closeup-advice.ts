// Gros plans autour des détections de l'IA. L'employé reste TOUJOURS celui qui décide : ces conseils l'aident à trancher, ils ne décident rien.
import type { FindingV2 } from './v2-api';

export type CloseupAdvice = 'suggest' | 'required' | 'done' | null;

/**
 * - `suggest` : l'IA n'est pas sûre (sous 85 %) et personne n'a encore décidé : un gros plan aide à trancher.
 * - `required` : dommage confirmé sans gros plan (la validation de l'état l'exige).
 * - `done` : le gros plan est là.
 */
export function closeupAdvice(f: Pick<FindingV2, 'decision' | 'toVerify' | 'manual' | 'closeupPhotoId'>): CloseupAdvice {
  if (f.decision === 'confirme') return f.closeupPhotoId ? 'done' : 'required';
  if (f.decision === 'propose' && f.toVerify && !f.manual && !f.closeupPhotoId) return 'suggest';
  return null;
}

/**
 * Détection douteuse : deux photos du même endroit, la seconde en se décalant d'environ 30 cm. Un reflet se déplace avec le point de vue,
 * un vrai dommage reste au même endroit de la carrosserie : l'employé (et le rapport) voient la différence.
 */
export const closeupShotCount = (toVerify: boolean): 1 | 2 => (toVerify ? 2 : 1);
