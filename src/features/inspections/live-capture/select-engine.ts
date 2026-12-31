// Choix de la caméra : Vision Camera (contrôle en direct) dans le build natif, caméra d'Expo (simplifiée) dans Expo Go.
// Le fichier du moteur natif n'est chargé que si le module natif est présent : son import planterait Expo Go.
import { Platform, TurboModuleRegistry } from 'react-native';

import type { UseCameraEngine } from './engine';

// Sur le web (version installable), pas de module natif : on prend toujours la caméra simplifiée.
const hasNativeCamera = Platform.OS !== 'web' && TurboModuleRegistry.get('NitroModules') !== null;
// eslint-disable-next-line @typescript-eslint/no-require-imports
export const useCameraEngine: UseCameraEngine = hasNativeCamera ? require('./native-engine').useNativeEngine : require('./simple-engine').useSimpleEngine;
