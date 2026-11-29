// État de la prise de vue en direct (une seule fonction pure : testable) : stabilité, flash, bouton « Forcer la capture ».
// Les mesures arrivent environ 6 fois par seconde ; un « tick » toutes les 500 ms fait avancer l'horloge même si la caméra ne renvoie plus rien
// (c'est ce qui garantit que le bouton « Forcer la capture » apparaît toujours).
import { liveGuidance, nextValidSince, STALE_MS, type LiveGuidance } from './guidance';
import { AUTO_TORCH_MS, nextLowLightSince, nextNotGreenSince, showForceButton } from './safety';
import { DEFAULT_THRESHOLDS, qualityIssues, type QualityMetrics, type QualityThresholds } from './quality';

export type SessionState = {
  now: number;
  metrics: (QualityMetrics & { at: number }) | null;
  validSince: number | null;
  notGreenSince: number | null;
  lowSince: number | null;
  /** Flash allumé automatiquement (reste allumé : sa lumière fait remonter la luminosité mesurée). */
  torchAuto: boolean;
  torchManualOn: boolean;
  torchManualOff: boolean;
};

export const initialSession: SessionState = { now: 0, metrics: null, validSince: null, notGreenSince: null, lowSince: null, torchAuto: false, torchManualOn: false, torchManualOff: false };

export type SessionAction =
  | { type: 'metrics'; metrics: QualityMetrics; at: number; thresholds: QualityThresholds; hasTorch: boolean }
  | { type: 'tick'; at: number }
  | { type: 'tapTorch'; hasTorch: boolean }
  /** Nouvelle prise de vue (autre angle, reprise) : on repart de zéro, le chronomètre du bouton « Forcer » démarre maintenant. */
  | { type: 'newShot'; at: number };

export const torchIsOn = (s: SessionState, hasTorch: boolean): boolean => hasTorch && (s.torchManualOn || (s.torchAuto && !s.torchManualOff));

export function sessionReducer(s: SessionState, a: SessionAction): SessionState {
  switch (a.type) {
    case 'tick': {
      const started = s.notGreenSince === null && s.validSince === null ? { notGreenSince: a.at } : {};
      return { ...s, ...started, now: a.at };
    }
    case 'newShot':
      return { ...s, now: a.at, metrics: null, validSince: null, notGreenSince: a.at, lowSince: null };
    case 'metrics': {
      const valid = qualityIssues(a.metrics, a.thresholds).length === 0;
      const lowSince = nextLowLightSince(s.lowSince, a.metrics.brightness, a.at, a.thresholds.minBrightness);
      const lowLongEnough = a.hasTorch && lowSince !== null && a.at - lowSince >= AUTO_TORCH_MS;
      return {
        ...s,
        now: a.at,
        metrics: { ...a.metrics, at: a.at },
        validSince: nextValidSince(s.validSince, valid, a.at),
        notGreenSince: nextNotGreenSince(s.notGreenSince, valid, a.at),
        lowSince,
        torchAuto: s.torchAuto || lowLongEnough,
      };
    }
    case 'tapTorch':
      // On éteint à la main : le flash automatique ne se rallume plus de lui-même. On allume à la main : il reste allumé.
      return torchIsOn(s, a.hasTorch) ? { ...s, torchManualOn: false, torchManualOff: true } : { ...s, torchManualOn: true, torchManualOff: false };
  }
}

export type LiveView = { guidance: LiveGuidance; showForce: boolean; torchOn: boolean; torchJustAuto: boolean };

/** Ce qu'il faut afficher à l'instant `state.now`. Une mesure trop ancienne (caméra figée) est traitée comme « pas de mesure » : bouton verrouillé. */
export function deriveView(s: SessionState, hasTorch: boolean, thresholds: QualityThresholds = DEFAULT_THRESHOLDS): LiveView {
  const fresh = s.metrics !== null && s.now - s.metrics.at <= STALE_MS;
  const guidance = liveGuidance(fresh ? s.metrics : null, s.validSince === null ? 0 : s.now - s.validSince, thresholds);
  return {
    guidance,
    showForce: showForceButton(s.notGreenSince, s.now),
    torchOn: torchIsOn(s, hasTorch),
    torchJustAuto: hasTorch && s.torchAuto && !s.torchManualOn && !s.torchManualOff,
  };
}
