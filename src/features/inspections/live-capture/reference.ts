// Calque « photo de départ » au retour : choix de la photo de référence de chaque angle et réglage de la transparence. Logique PURE.
import { LIVE_ANGLES, type LiveAngle } from './angles';

export type ReferencePhoto = { angle: string; kind: string; seq: number; validation: 'non_verifiee' | 'valide' | 'refusee'; url: string; storageBucket: string };

/** Pour chaque angle du parcours : la photo de départ non refusée, en préférant une photo validée, puis la plus récente. */
export function pickReferencePhotos(photos: readonly ReferencePhoto[]): Partial<Record<LiveAngle, ReferencePhoto>> {
  const out: Partial<Record<LiveAngle, ReferencePhoto>> = {};
  for (const angle of LIVE_ANGLES) {
    const best = photos
      .filter((p) => p.angle === angle && p.kind === 'face' && p.validation !== 'refusee')
      .sort((a, b) => Number(b.validation === 'valide') - Number(a.validation === 'valide') || b.seq - a.seq)[0];
    if (best) out[angle] = best;
  }
  return out;
}

/** Transparences proposées par le bouton rapide : 0 = calque masqué. Chaque appui passe au niveau suivant. */
export const OVERLAY_LEVELS = [0.4, 0.65, 0.2, 0] as const;
export const nextOverlayLevel = (current: number): number => {
  const i = OVERLAY_LEVELS.findIndex((l) => l === current);
  return OVERLAY_LEVELS[(i + 1) % OVERLAY_LEVELS.length];
};
export const DEFAULT_OVERLAY_LEVEL = OVERLAY_LEVELS[0];
