import { useLocalSearchParams } from 'expo-router';
import { TurboModuleRegistry } from 'react-native';

import { LiveCaptureScreen } from '@/features/inspections/live-capture-screen';
import type { UseCameraEngine } from '@/features/inspections/live-capture/engine';
import type { InspectionV2Type } from '@/features/inspections/v2-api';

// Vision Camera n'existe que dans le build de test / la production. Dans Expo Go, on charge la caméra simplifiée (sans contrôle en direct).
// Le fichier du moteur natif n'est chargé que s'il est présent : son import planterait Expo Go.
const hasNativeCamera = TurboModuleRegistry.get('NitroModules') !== null;
// eslint-disable-next-line @typescript-eslint/no-require-imports
const useEngine: UseCameraEngine = hasNativeCamera ? require('@/features/inspections/live-capture/native-engine').useNativeEngine : require('@/features/inspections/live-capture/simple-engine').useSimpleEngine;

export default function InspectionTourRoute() {
  const p = useLocalSearchParams<{ agencyId: string; vehicleId: string; rentalId?: string; type?: string; returnTo?: string }>();
  return <LiveCaptureScreen agencyId={p.agencyId} vehicleId={p.vehicleId} rentalId={p.rentalId ? p.rentalId : null} type={(p.type as InspectionV2Type) ?? 'depart'} returnTo={p.returnTo} useEngine={useEngine} />;
}
