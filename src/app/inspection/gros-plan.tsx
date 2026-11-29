import { useLocalSearchParams } from 'expo-router';

import { CloseupScreen } from '@/features/inspections/closeup-screen';

export default function InspectionCloseupRoute() {
  const p = useLocalSearchParams<{ inspectionId: string; agencyId: string; findingId: string; pair?: string }>();
  return <CloseupScreen inspectionId={p.inspectionId} agencyId={p.agencyId} findingId={p.findingId} pair={p.pair === '1'} />;
}
