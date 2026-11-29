// Vue de l'intérieur d'une photo : celle RECONNUE par l'IA (tableau de bord, sièges avant, sièges arrière, coffre), sinon celle que l'employé visait.
import { ANGLE_OF_INTERIOR, INTERIOR_SHOTS } from '../../../supabase/functions/_shared/inspection-v2';
import type { PhotoV2 } from './photo-progress';

export const INTERIOR_ANGLES: readonly string[] = INTERIOR_SHOTS.map((shot) => ANGLE_OF_INTERIOR[shot]);

/** Vue de l'intérieur qui compte pour cette photo (null si ce n'est pas une photo d'intérieur). */
export function effectiveInteriorAngle(photo: Pick<PhotoV2, 'kind' | 'angle' | 'detectedInterior'>): string | null {
  if (photo.kind !== 'interior') return null;
  return photo.detectedInterior ?? (INTERIOR_ANGLES.includes(photo.angle) ? photo.angle : null);
}

/** Vue reconnue PAR L'IA seulement (null si l'IA n'a pas pu la dire). */
export const recognizedInteriorAngle = (photo: Pick<PhotoV2, 'kind' | 'detectedInterior'>): string | null => (photo.kind === 'interior' ? (photo.detectedInterior ?? null) : null);

/** Dernière vue d'intérieur reconnue par l'IA sur une photo non refusée (pour dire à l'employé ce que l'app a compris). */
export function latestRecognizedInterior(photos: readonly PhotoV2[]): string | null {
  for (let i = photos.length - 1; i >= 0; i--) {
    const p = photos[i];
    if (p.validation !== 'refusee' && recognizedInteriorAngle(p)) return recognizedInteriorAngle(p);
  }
  return null;
}
