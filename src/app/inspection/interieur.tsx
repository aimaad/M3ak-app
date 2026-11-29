import { useLocalSearchParams } from 'expo-router';

import { InteriorScreen } from '@/features/inspections/interior-screen';
import { useCameraEngine } from '@/features/inspections/live-capture/select-engine';

export default function InspectionInteriorRoute() {
  const p = useLocalSearchParams<{ inspectionId: string; agencyId: string; type?: string; returnTo?: string; photos?: string; retake?: string }>();
  return <InteriorScreen inspectionId={p.inspectionId} agencyId={p.agencyId} type={p.type ?? 'depart'} returnTo={p.returnTo} withPhotos={p.photos !== '0'} retake={p.retake} useEngine={useCameraEngine} />;
}
