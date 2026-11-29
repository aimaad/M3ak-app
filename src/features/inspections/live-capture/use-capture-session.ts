// Séance de prise de vue commune au tour de la voiture et aux roues : état (stabilité, flash, bouton « Forcer »), horloge et mesures de la caméra.
import { useEffect, useReducer, useRef } from 'react';

import type { CameraEngine } from './engine';
import { SIMPLE_GUIDANCE } from './guidance';
import type { QualityThresholds } from './quality';
import { deriveView, initialSession, sessionReducer } from './session';

/**
 * `active` : la caméra est à l'écran. `resetKey` : change à chaque nouvelle séquence (autre étape) : l'horloge repart de zéro.
 * Sans analyse en direct (Expo Go) : bouton toujours libre, pas de couleur de contrôle, le serveur juge la photo.
 */
export function useCaptureSession({ engine, active, resetKey, thresholds }: { engine: CameraEngine; active: boolean; resetKey: string; thresholds: QualityThresholds }) {
  const [session, dispatch] = useReducer(sessionReducer, initialSession);
  const hasTorch = engine.hasTorch;

  // Horloge : fait avancer l'état même si la caméra ne renvoie plus de mesure (garantit l'apparition du bouton « Forcer »).
  useEffect(() => {
    if (!active) return;
    dispatch({ type: 'newShot', at: Date.now() });
    const timer = setInterval(() => dispatch({ type: 'tick', at: Date.now() }), 500);
    return () => clearInterval(timer);
  }, [active, resetKey]);

  const metrics = engine.metrics;
  const lastMetrics = useRef<typeof metrics>(null);
  useEffect(() => {
    if (!metrics || metrics === lastMetrics.current) return;
    lastMetrics.current = metrics;
    dispatch({ type: 'metrics', metrics, at: metrics.at, thresholds, hasTorch });
  }, [metrics, thresholds, hasTorch]);

  const view = deriveView(session, hasTorch, thresholds);
  const guidance = engine.live ? view.guidance : SIMPLE_GUIDANCE;
  return { session, dispatch, view, guidance };
}
