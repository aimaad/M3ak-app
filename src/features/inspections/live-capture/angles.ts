// Parcours guidé : 6 angles obligatoires, dans l'ordre. Les identifiants sont ceux de l'inspection (PhotoAngle).
import type { PhotoAngle } from '../types';

/** Les 6 angles demandés (dans cet ordre) + les 2 profils que le serveur exige aussi (8 faces), placés au bon endroit du tour. */
export const LIVE_ANGLES = ['avant', 'avant_droit', 'lateral_droit', 'arriere_droit', 'arriere', 'arriere_gauche', 'lateral_gauche', 'avant_gauche'] as const satisfies readonly PhotoAngle[];
export type LiveAngle = (typeof LIVE_ANGLES)[number];

export type LiveProgress = { done: number; total: number; current: LiveAngle | null; complete: boolean; fraction: number };

/** Avancement à partir des angles déjà validés (l'ordre de prise n'a pas d'importance : on reprend le premier manquant). */
export function liveProgress(captured: readonly string[]): LiveProgress {
  const have = new Set(captured);
  const current = LIVE_ANGLES.find((a) => !have.has(a)) ?? null;
  const done = LIVE_ANGLES.filter((a) => have.has(a)).length;
  return { done, total: LIVE_ANGLES.length, current, complete: current === null, fraction: done / LIVE_ANGLES.length };
}

/** Reprendre une photo : on retire l'angle des angles validés ; il redevient l'angle courant s'il est le premier manquant. */
export function retake(captured: readonly string[], angle: LiveAngle): string[] {
  return captured.filter((a) => a !== angle);
}
