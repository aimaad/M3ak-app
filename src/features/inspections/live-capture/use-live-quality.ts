// Lecture des images de la caméra (Vision Camera) : mesure la qualité ~6 fois par seconde sur le fil de la caméra, sans bloquer l'écran.
// Seuls les trois chiffres mesurés repassent sur le fil principal de l'app.
import { useCallback, useState } from 'react';
import { useSharedValue } from 'react-native-reanimated';
import { useFrameOutput } from 'react-native-vision-camera';
import { scheduleOnRN } from 'react-native-worklets';

import { CENTER_ROI, DEFAULT_THRESHOLDS, measureFrame, type QualityMetrics } from './quality';

/** Une mesure toutes les 160 ms ≈ 6 images par seconde : assez réactif, et ménage la batterie. */
export const MEASURE_INTERVAL_MS = 160;

export type LiveMetrics = QualityMetrics & { at: number };

export function useLiveQuality(enabled: boolean) {
  const [metrics, setMetrics] = useState<LiveMetrics | null>(null);
  // Valeur partagée (et non une variable de composant) : le fil de la caméra en reçoit une copie, la mémoire partagée reste commune.
  const lastRun = useSharedValue(0);

  const publish = useCallback((m: QualityMetrics) => setMetrics({ ...m, at: Date.now() }), []);

  const frameOutput = useFrameOutput({
    // Image réduite (480×640) en YUV : le plan Y est directement l'image en niveaux de gris, sans conversion.
    targetResolution: { width: 480, height: 640 },
    pixelFormat: 'yuv',
    enablePhysicalBufferRotation: true,
    dropFramesWhileBusy: true,
    onFrame(frame) {
      'worklet';
      try {
        const now = Date.now();
        if (!enabled || now - lastRun.value < MEASURE_INTERVAL_MS) return;
        lastRun.value = now;
        const plane = frame.getPlanes()[0];
        if (!plane) return;
        const gray = { data: new Uint8Array(plane.getPixelBuffer()), width: plane.width, height: plane.height, stride: plane.bytesPerRow };
        scheduleOnRN(publish, measureFrame(gray, CENTER_ROI, DEFAULT_THRESHOLDS));
      } finally {
        frame.dispose();
      }
    },
  });

  return { frameOutput, metrics };
}
