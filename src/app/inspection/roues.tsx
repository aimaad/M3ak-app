import { useLocalSearchParams } from 'expo-router';

import { useCameraEngine } from '@/features/inspections/live-capture/select-engine';
import { WheelsScreen } from '@/features/inspections/wheels-screen';

export default function InspectionWheelsRoute() {
  const p = useLocalSearchParams<{ inspectionId: string; agencyId: string; type?: string; returnTo?: string; retake?: string }>();
  return <WheelsScreen inspectionId={p.inspectionId} agencyId={p.agencyId} type={p.type ?? 'depart'} returnTo={p.returnTo} useEngine={useCameraEngine} retake={p.retake} />;
}
