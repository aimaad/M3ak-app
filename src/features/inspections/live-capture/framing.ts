// Cadrage de la voiture détectée : trop près, trop loin, décentrée. S'adapte à la taille de chaque voiture (plus de silhouette fixe).
import type { Box } from './detection';

export type FramingIssue = 'noVehicle' | 'moveBack' | 'moveCloser' | 'center';

export type FramingRules = {
  /** La voiture doit occuper au moins cette part de la largeur de l'image. */
  minWidth: number;
  /** Une voiture qui touche le bord gauche ou droit à cette marge près est « coupée ». */
  edgeMargin: number;
  /** Décalage maximal du centre de la voiture par rapport au centre de l'image (en proportion de l'image). */
  maxOffsetX: number;
  maxOffsetY: number;
};
export const DEFAULT_FRAMING: FramingRules = { minWidth: 0.55, edgeMargin: 0.01, maxOffsetX: 0.15, maxOffsetY: 0.22 };

/** Premier problème de cadrage (le plus important d'abord), ou null si la voiture est bien cadrée. */
export function framingIssue(box: Box | null, rules: FramingRules = DEFAULT_FRAMING): FramingIssue | null {
  'worklet';
  if (!box) return 'noVehicle';
  if (box.x < rules.edgeMargin || box.x + box.w > 1 - rules.edgeMargin) return 'moveBack';
  if (box.w < rules.minWidth) return 'moveCloser';
  if (Math.abs(box.x + box.w / 2 - 0.5) > rules.maxOffsetX || Math.abs(box.y + box.h / 2 - 0.5) > rules.maxOffsetY) return 'center';
  return null;
}
