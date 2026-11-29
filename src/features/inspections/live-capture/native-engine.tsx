// Moteur Vision Camera. Ce fichier importe le module natif : il ne doit être chargé QUE si le module est présent (voir tour.tsx).
import { Camera, CommonResolutions, useCameraDevice, useCameraPermission, usePhotoOutput } from 'react-native-vision-camera';

import type { CameraEngine, UseCameraEngine } from './engine';
import { useLiveQuality } from './use-live-quality';

export const useNativeEngine: UseCameraEngine = ({ analyze }): CameraEngine => {
  const { hasPermission, requestPermission } = useCameraPermission();
  const device = useCameraDevice('back');
  const photoOutput = usePhotoOutput({ targetResolution: CommonResolutions.FHD_4_3, quality: 0.9 });
  const { frameOutput, metrics, detecting } = useLiveQuality(analyze);
  return {
    live: true,
    available: Boolean(device),
    hasPermission,
    requestPermission,
    hasTorch: device?.hasTorch ?? false,
    detecting,
    metrics,
    renderCamera: ({ torchOn }) => (device ? <Camera style={{ flex: 1 }} device={device} isActive outputs={[photoOutput, frameOutput]} torchMode={torchOn ? 'on' : 'off'} resizeMode="cover" /> : null),
    takePhoto: async () => {
      const file = await photoOutput.capturePhotoToFile({ flashMode: 'off' }, {});
      return { uri: `file://${file.filePath}`, width: file.width, height: file.height, orientation: file.orientation };
    },
  };
};
