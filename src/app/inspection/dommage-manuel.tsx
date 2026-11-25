import { useLocalSearchParams } from 'expo-router';

import { ManualDamageScreen } from '@/features/inspections/manual-damage-screen';

export default function InspectionManualDamageRoute() {
  const p = useLocalSearchParams<{ inspectionId: string; agencyId: string }>();
  return <ManualDamageScreen inspectionId={p.inspectionId} agencyId={p.agencyId} />;
}
