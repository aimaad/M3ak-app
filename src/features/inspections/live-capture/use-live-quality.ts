// Lecture des images de la caméra (Vision Camera) : mesure la qualité ~6 fois par seconde sur le fil de la caméra, sans bloquer l'écran.
// Seuls les chiffres mesurés (et la voiture détectée) repassent sur le fil principal de l'app.
import { useTensorflowModel } from 'react-native-fast-tflite';
import { useCallback, useState } from 'react';
import { useSharedValue } from 'react-native-reanimated';
import { useFrameOutput } from 'react-native-vision-camera';
import { scheduleOnRN } from 'react-native-worklets';

import { pickVehicle, pixelLayout, toGray, toModelInput, type Box } from './detection';
import { CENTER_ROI, DEFAULT_THRESHOLDS, measureFrame, type QualityMetrics } from './quality';

/** Une mesure toutes les 160 ms ≈ 6 images par seconde : assez réactif, et ménage la batterie. */
export const MEASURE_INTERVAL_MS = 160;
// Modèle SSD MobileNet (COCO) embarqué : détecte voitures, bus et camions.
// eslint-disable-next-line @typescript-eslint/no-require-imports
const CAR_MODEL = require('../../../../assets/models/car-detector.tflite');

export type LiveMetrics = QualityMetrics & { at: number };

export function useLiveQuality(enabled: boolean) {
  const [metrics, setMetrics] = useState<LiveMetrics | null>(null);
  const [detectorWorks, setDetectorWorks] = useState(false);
  // Valeur partagée (et non une variable de composant) : le fil de la caméra en reçoit une copie, la mémoire partagée reste commune.
  const lastRun = useSharedValue(0);
  const plugin = useTensorflowModel(CAR_MODEL, []);
  const model = plugin.state === 'loaded' ? plugin.model : undefined;

  const publish = useCallback((m: QualityMetrics) => {
    setMetrics({ ...m, at: Date.now() });
    setDetectorWorks(m.carBox !== undefined);
  }, []);

  const frameOutput = useFrameOutput({
    // Image réduite (480×640) en couleur : qualité et détection partent de la même image.
    targetResolution: { width: 480, height: 640 },
    pixelFormat: 'rgb',
    enablePhysicalBufferRotation: true,
    dropFramesWhileBusy: true,
    onFrame(frame) {
      'worklet';
      try {
        const now = Date.now();
        if (!enabled || now - lastRun.value < MEASURE_INTERVAL_MS) return;
        lastRun.value = now;
        const layout = pixelLayout(frame.pixelFormat);
        if (!layout) return;
        const rgb = { data: new Uint8Array(frame.getPixelBuffer()), width: frame.width, height: frame.height, stride: frame.bytesPerRow, layout };
        const measured = measureFrame(toGray(rgb), CENTER_ROI, DEFAULT_THRESHOLDS);
        // Détection de la voiture : en cas d'échec, on n'en tient pas compte (repli sur la densité de contours).
        let carBox: Box | null | undefined;
        if (model) {
          try {
            const out = model.runSync([toModelInput(rgb).buffer as ArrayBuffer]);
            carBox = pickVehicle(new Float32Array(out[0]), new Float32Array(out[1]), new Float32Array(out[2]), new Float32Array(out[3])[0]);
          } catch {
            carBox = undefined;
          }
        }
        scheduleOnRN(publish, { ...measured, carBox });
      } finally {
        frame.dispose();
      }
    },
  });

  return { frameOutput, metrics, detecting: detectorWorks };
}
