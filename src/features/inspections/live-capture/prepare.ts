// Préparation de la photo avant envoi : taille maximale 1080 px, JPEG qualité 85 %, métadonnées de la prise de vue.
import type { LiveAngle } from './angles';
import type { QualityMetrics } from './quality';

export const MAX_SIDE_PX = 1080;
export const JPEG_QUALITY = 0.85;

/** Dimensions après réduction : le grand côté vaut au plus `maxSide`, proportions conservées, jamais d'agrandissement. */
export function targetSize(width: number, height: number, maxSide = MAX_SIDE_PX): { width: number; height: number } {
  const longest = Math.max(width, height);
  if (longest <= maxSide) return { width: Math.round(width), height: Math.round(height) };
  const ratio = maxSide / longest;
  return { width: Math.round(width * ratio), height: Math.round(height * ratio) };
}

export type CaptureMetadata = { angle: LiveAngle | 'detail_zoom'; capturedAt: string; sharpness: number; brightness: number; forcedCapture: boolean; liveChecked: boolean };

export function buildMetadata(angle: LiveAngle | 'detail_zoom', metrics: QualityMetrics, now: Date = new Date(), forcedCapture = false, liveChecked = true): CaptureMetadata {
  return { angle, forcedCapture, liveChecked, capturedAt: now.toISOString(), sharpness: Math.round(metrics.sharpness * 10) / 10, brightness: Math.round(metrics.brightness * 10) / 10 };
}

/** Dimensions réellement affichées d'une photo : la caméra donne la taille du capteur et l'orientation (EXIF) à part. */
export function orientedSize(width: number, height: number, orientation: 'up' | 'right' | 'down' | 'left'): { width: number; height: number } {
  return orientation === 'left' || orientation === 'right' ? { width: height, height: width } : { width, height };
}

/** Réduction à appliquer (null = photo déjà assez petite) : on fixe le grand côté, l'autre suit les proportions. Jamais d'agrandissement. */
export function resizeAction(width: number, height: number, maxSide = MAX_SIDE_PX): { width: number } | { height: number } | null {
  if (Math.max(width, height) <= maxSide) return null;
  return width >= height ? { width: maxSide } : { height: maxSide };
}
