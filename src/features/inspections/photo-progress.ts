// Avancement du tour calculé à partir de ce que le SERVEUR a reçu (jamais à partir de ce que le téléphone croit avoir pris).
import { asFace, effectiveFace } from '../../../supabase/functions/_shared/inspection-v2';
import { emptyProgress, type TourProgress } from './tour-guidance';

export type PhotoV2 = { id: string; angle: string; kind: string; seq: number; validation: 'non_verifiee' | 'valide' | 'refusee'; detectedFace: string | null; rejectReason: string | null; plateRead?: string | null; plateCheck?: 'match' | 'close' | 'mismatch' | null; readOdometer?: number | null; readFuel?: number | null; readCleanliness?: 'propre' | 'sale' | 'tres_sale' | null; detectedInterior?: string | null };

export { asFace };

/**
 * Une photo compte pour une face seulement si le serveur l'a REÇUE et VALIDÉE (en mode manuel, sans IA : reçue et non refusée).
 * Si le serveur reconnaît une autre face que celle visée, la photo compte pour la face reconnue (l'angle visé reste dans les données).
 */
export function progressFromPhotos(photos: PhotoV2[], manual = false): TourProgress {
  const progress = emptyProgress();
  for (const p of photos) {
    const face = effectiveFace({ angle: p.angle, kind: p.kind, detectedFace: p.detectedFace });
    if (!face) continue;
    const counts = p.validation === 'valide' || (manual && p.validation === 'non_verifiee');
    if (!counts) continue;
    progress[face] = Math.min(3, progress[face] + 1);
  }
  return progress;
}

/** Prochain numéro de photo pour un angle (les numéros ne se réutilisent jamais : les refusées restent comme preuve). */
export const nextSeq = (photos: PhotoV2[], angle: string): number => photos.filter((p) => p.angle === angle).reduce((m, p) => Math.max(m, p.seq), 0) + 1;
