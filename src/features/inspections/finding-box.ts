// Cadre d'un dommage sur sa photo : lecture sûre de la base, et position en pourcentages. Logique pure.
import type { BBox } from '../../../supabase/functions/_shared/inspection-v2';

/** Cadre du dommage sur la photo (proportions 0-1), ou null s'il est absent ou invalide. */
export function parseBox(raw: unknown): BBox | null {
  if (!raw || typeof raw !== 'object') return null;
  const b = raw as Record<string, unknown>;
  const [x, y, w, h] = [b.x, b.y, b.w, b.h].map(Number);
  if (![x, y, w, h].every(Number.isFinite) || w <= 0 || h <= 0) return null;
  return { x: Math.min(1, Math.max(0, x)), y: Math.min(1, Math.max(0, y)), w: Math.min(1, w), h: Math.min(1, h) };
}

/** Position du cadre en pourcentages de l'image. */
export const boxStyle = (box: BBox) => ({ left: `${box.x * 100}%` as const, top: `${box.y * 100}%` as const, width: `${box.w * 100}%` as const, height: `${box.h * 100}%` as const });
