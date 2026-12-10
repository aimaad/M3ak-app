import { useLocalSearchParams } from 'expo-router';

import { ShotSequence } from '@/features/inspections/shot-sequence';
import { useLanguage } from '@/i18n/use-language';
import { safeBack } from '@/lib/navigation';

/** Photo du tableau de bord (kilométrage visible) : le minimum demandé même quand l'inspection est passée. */
export default function InspectionDashboardRoute() {
  const p = useLocalSearchParams<{ inspectionId: string; agencyId: string }>();
  const { t } = useLanguage();
  return (
    <ShotSequence
      agencyId={p.agencyId}
      inspectionId={p.inspectionId}
      evidenceKind="interior"
      frame={{ kind: 'wide' }}
      title={t('departure.etat.dashboardTitle')}
      shots={[{ key: 'tableau_de_bord', angle: 'tableau_de_bord', label: t('inspectionInterior.shotsIntro', { shot: t('inspectionInterior.shots.tableau_de_bord') }) }]}
      onDone={() => safeBack()}
    />
  );
}
