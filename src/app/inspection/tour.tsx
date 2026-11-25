import { useLocalSearchParams } from 'expo-router';

import { TourScreen } from '@/features/inspections/tour-screen';
import type { InspectionV2Type } from '@/features/inspections/v2-api';

export default function InspectionTourRoute() {
  const p = useLocalSearchParams<{ agencyId: string; vehicleId: string; rentalId?: string; type?: string; returnTo?: string }>();
  return <TourScreen agencyId={p.agencyId} vehicleId={p.vehicleId} rentalId={p.rentalId ? p.rentalId : null} type={(p.type as InspectionV2Type) ?? 'depart'} returnTo={p.returnTo} />;
}
