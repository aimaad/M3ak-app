import { router } from 'expo-router';

import { useLanguage } from '@/i18n/use-language';

import { WHEELS } from '../../../supabase/functions/_shared/inspection-v2';
import { ShotSequence } from './shot-sequence';

/** Les 4 roues : « Baissez-vous », cadre bas. Même chaîne de preuves que les faces (file d'envoi, SHA-256, heure du serveur). */
export function WheelsScreen({ inspectionId, agencyId, type, returnTo }: { inspectionId: string; agencyId: string; type: string; returnTo?: string }) {
  const { t } = useLanguage();
  return (
    <ShotSequence
      agencyId={agencyId}
      inspectionId={inspectionId}
      evidenceKind="face"
      frame={{ kind: 'low' }}
      title={t('inspectionWheels.title')}
      shots={WHEELS.map((wheel) => ({ key: wheel, angle: wheel, label: t(`inspectionWheels.wheels.${wheel}`), hint: t('inspectionWheels.crouch') }))}
      onDone={() => router.replace({ pathname: '/inspection/interieur', params: { inspectionId, agencyId, type, ...(returnTo ? { returnTo } : {}) } })}
    />
  );
}
