import { useLocalSearchParams } from 'expo-router';

import { LiveCaptureScreen } from '@/features/inspections/live-capture-screen';
import { useCameraEngine } from '@/features/inspections/live-capture/select-engine';
import type { LiveAngle } from '@/features/inspections/live-capture/angles';
import type { InspectionV2Type } from '@/features/inspections/v2-api';

export default function InspectionTourRoute() {
  const p = useLocalSearchParams<{ agencyId: string; vehicleId: string; rentalId?: string; type?: string; returnTo?: string; retake?: string }>();
  return <LiveCaptureScreen agencyId={p.agencyId} vehicleId={p.vehicleId} rentalId={p.rentalId ? p.rentalId : null} type={(p.type as InspectionV2Type) ?? 'depart'} returnTo={p.returnTo} useEngine={useCameraEngine} retake={p.retake as LiveAngle | undefined} />;
}
