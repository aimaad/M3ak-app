// Décision en direct : message affiché, couleur du contour, bouton de prise de vue verrouillé ou non, prise automatique.
import { qualityIssues, DEFAULT_THRESHOLDS, type QualityMetrics, type QualityThresholds } from './quality';

/** Durée pendant laquelle l'image doit rester valide avant la prise automatique (ms). */
export const AUTO_CAPTURE_MS = 1000;
/** Au-delà de ce délai sans image analysée, on considère l'analyse arrêtée (le bouton se verrouille). */
export const STALE_MS = 1500;

export type GuidanceKey = 'live.tooDark' | 'live.tooBright' | 'live.blurry' | 'live.noVehicle' | 'live.moveBack' | 'live.moveCloser' | 'live.center' | 'live.hold' | 'live.ready' | 'live.waiting' | 'live.simple';
export type OutlineColor = 'red' | 'orange' | 'green' | 'white';
export const OUTLINE_COLORS: Record<OutlineColor, string> = { red: '#FF4D4F', orange: '#FFA940', green: '#3DDC84', white: '#FFFFFF' };
export type LiveGuidance = { key: GuidanceKey; color: OutlineColor; canCapture: boolean; autoCapture: boolean };

/** Sans analyse en direct (Expo Go) : contour neutre, bouton libre, pas de prise automatique. Le serveur contrôle la photo ensuite. */
export const SIMPLE_GUIDANCE: LiveGuidance = { key: 'live.simple', color: 'white', canCapture: true, autoCapture: false };

const KEY_BY_ISSUE = { tooDark: 'live.tooDark', tooBright: 'live.tooBright', blurry: 'live.blurry', noVehicle: 'live.noVehicle', moveBack: 'live.moveBack', moveCloser: 'live.moveCloser', center: 'live.center' } as const;

/**
 * `validSinceMs` : depuis combien de temps (ms) les 3 critères sont continuellement valides (0 si pas valide maintenant).
 * Rouge : aucune mesure ou plusieurs problèmes · orange : un seul problème ou stabilisation en cours · vert : valide et stable.
 */
export function liveGuidance(metrics: QualityMetrics | null, validSinceMs: number, thresholds: QualityThresholds = DEFAULT_THRESHOLDS): LiveGuidance {
  if (!metrics) return { key: 'live.waiting', color: 'red', canCapture: false, autoCapture: false };
  const issues = qualityIssues(metrics, thresholds);
  if (issues.length > 0) return { key: KEY_BY_ISSUE[issues[0]], color: issues.length === 1 ? 'orange' : 'red', canCapture: false, autoCapture: false };
  if (validSinceMs < AUTO_CAPTURE_MS) return { key: 'live.hold', color: 'orange', canCapture: true, autoCapture: false };
  return { key: 'live.ready', color: 'green', canCapture: true, autoCapture: true };
}

/** Suivi de la stabilité : renvoie le nouveau « depuis combien de temps c'est valide » (ms) à partir de l'image qui vient d'être mesurée. */
export function nextValidSince(prevValidSince: number | null, valid: boolean, now: number): number | null {
  if (!valid) return null;
  return prevValidSince ?? now;
}
