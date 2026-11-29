// Moteur simplifié (Expo Go) : caméra d'Expo, sans analyse en direct. Même parcours, mêmes envois ; le serveur contrôle chaque photo.
import { CameraView, useCameraPermissions } from 'expo-camera';
import { useRef } from 'react';

import type { CameraEngine, UseCameraEngine } from './engine';

export const useSimpleEngine: UseCameraEngine = (): CameraEngine => {
  const [permission, requestPermission] = useCameraPermissions();
  const cameraRef = useRef<CameraView>(null);
  return {
    live: false,
    available: true,
    hasPermission: permission?.granted ?? false,
    requestPermission,
    hasTorch: true,
    detecting: false,
    metrics: null,
    renderCamera: ({ torchOn }) => <CameraView ref={cameraRef} style={{ flex: 1 }} facing="back" enableTorch={torchOn} />,
    takePhoto: async () => {
      if (!cameraRef.current) throw new Error('camera_not_ready');
      const shot = await cameraRef.current.takePictureAsync({ quality: 0.9 });
      return { uri: shot.uri, width: shot.width, height: shot.height, orientation: 'up' };
    },
  };
};
