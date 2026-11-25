import { useLocalSearchParams } from 'expo-router';

import { MapScreen } from '@/features/inspections/map-screen';

export default function InspectionMapRoute() {
  const p = useLocalSearchParams<{ inspectionId: string; type?: string }>();
  return <MapScreen inspectionId={p.inspectionId} type={p.type ?? 'depart'} />;
}
