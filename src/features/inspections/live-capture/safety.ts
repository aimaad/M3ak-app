// Sécurités anti-blocage : flash automatique en cas de manque de lumière, bouton « Forcer la capture » après un délai.
import { DEFAULT_THRESHOLDS } from './quality';

/** Manque de lumière continu au bout duquel on allume le flash tout seul (ms). */
export const AUTO_TORCH_MS = 2000;
/** Délai sans image verte au bout duquel le bouton « Forcer la capture » apparaît (ms). */
export const FORCE_BUTTON_MS = 5000;

/** Depuis quand (horloge en ms) la luminosité est sous le minimum sans interruption ; null si elle est correcte. */
export function nextLowLightSince(prev: number | null, brightness: number | null, now: number, min = DEFAULT_THRESHOLDS.minBrightness): number | null {
  if (brightness === null || brightness >= min) return null;
  return prev ?? now;
}
export const shouldAutoTorch = (lowSince: number | null, now: number, hasTorch: boolean): boolean => hasTorch && lowSince !== null && now - lowSince >= AUTO_TORCH_MS;

/** Depuis quand (ms) l'image n'est PAS verte sans interruption ; null dès qu'elle l'est (ou si la caméra est en pause). */
export function nextNotGreenSince(prev: number | null, green: boolean, now: number): number | null {
  return green ? null : (prev ?? now);
}
export const showForceButton = (notGreenSince: number | null, now: number): boolean => notGreenSince !== null && now - notGreenSince >= FORCE_BUTTON_MS;

/** Le flash a été allumé automatiquement : on ne le rallume pas contre la volonté de la personne qui l'a éteint à la main. */
export type TorchState = { on: boolean; manualOff: boolean };
export function torchAfterAuto(state: TorchState, auto: boolean): TorchState {
  return auto && !state.manualOff && !state.on ? { ...state, on: true } : state;
}
export const torchAfterTap = (state: TorchState): TorchState => (state.on ? { on: false, manualOff: true } : { on: true, manualOff: false });
