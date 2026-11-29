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

export type CaptureMetadata = { angle: LiveAngle | 'detail_zoom'; capturedAt: string; sharpness: number; brightness: number; forcedCapture: boolean };

export function buildMetadata(angle: LiveAngle | 'detail_zoom', metrics: QualityMetrics, now: Date = new Date(), forcedCapture = false): CaptureMetadata {
  return { angle, forcedCapture, capturedAt: now.toISOString(), sharpness: Math.round(metrics.sharpness * 10) / 10, brightness: Math.round(metrics.brightness * 10) / 10 };
}
