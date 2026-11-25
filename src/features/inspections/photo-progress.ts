// Avancement du tour calculé à partir de ce que le SERVEUR a reçu (jamais à partir de ce que le téléphone croit avoir pris).
import { FACE_OF_ANGLE, FACES, type Face } from '../../../supabase/functions/_shared/inspection-v2';
import { emptyProgress, type TourProgress } from './tour-guidance';

export type PhotoV2 = { id: string; angle: string; kind: string; seq: number; validation: 'non_verifiee' | 'valide' | 'refusee'; detectedFace: string | null; rejectReason: string | null };

export const asFace = (value: string | null): Face | null => (value && (FACES as readonly string[]).includes(value) ? (value as Face) : value ? ((FACE_OF_ANGLE[value] as Face | undefined) ?? null) : null);

/**
 * Une photo compte pour une face seulement si le serveur l'a REÇUE et VALIDÉE (en mode manuel, sans IA : reçue et non refusée).
 * Si le serveur reconnaît une autre face que celle visée, la photo compte pour la face reconnue.
 */
export function progressFromPhotos(photos: PhotoV2[], manual = false): TourProgress {
  const progress = emptyProgress();
  for (const p of photos) {
    if (p.kind !== 'face' || !(FACE_OF_ANGLE[p.angle] as Face | undefined)) continue;
    const counts = p.validation === 'valide' || (manual && p.validation === 'non_verifiee');
    if (!counts) continue;
    const face = asFace(p.detectedFace) ?? (FACE_OF_ANGLE[p.angle] as Face);
    progress[face] = Math.min(3, progress[face] + 1);
  }
  return progress;
}

/** Prochain numéro de photo pour un angle (les numéros ne se réutilisent jamais : les refusées restent comme preuve). */
export const nextSeq = (photos: PhotoV2[], angle: string): number => photos.filter((p) => p.angle === angle).reduce((m, p) => Math.max(m, p.seq), 0) + 1;
