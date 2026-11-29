// « Moteur caméra » : ce que l'écran de prise de photos attend d'une caméra. Deux réalisations :
//  * native-engine : Vision Camera (build de test / production) — contrôle qualité EN DIRECT et flash ;
//  * simple-engine : caméra d'Expo Go — mêmes étapes et mêmes envois, sans contrôle en direct (le serveur contrôle chaque photo).
import type { ReactNode } from 'react';

import type { LiveMetrics } from './use-live-quality';

export type CapturedPhoto = { uri: string; width: number; height: number; orientation: 'up' | 'right' | 'down' | 'left' };

export type CameraEngine = {
  /** Vrai si les images sont analysées en direct (netteté, luminosité, cadrage). */
  live: boolean;
  available: boolean;
  hasPermission: boolean;
  requestPermission: () => Promise<unknown>;
  hasTorch: boolean;
  /** Une voiture est détectée en direct (cadre qui suit la voiture) : la silhouette fixe n'est alors plus utile. */
  detecting: boolean;
  metrics: LiveMetrics | null;
  renderCamera: (options: { torchOn: boolean }) => ReactNode;
  takePhoto: () => Promise<CapturedPhoto>;
};

/** `analyze` : la caméra est à l'écran et les mesures sont utiles. */
export type UseCameraEngine = (options: { analyze: boolean }) => CameraEngine;
