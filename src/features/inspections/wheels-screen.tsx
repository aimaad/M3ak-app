// Les 4 roues (jante + pneu) : série de photos dans l'ordre qu'on veut, avec le schéma des roues pour choisir (voir stations-screen.tsx).
import { router } from 'expo-router';

import { useLanguage } from '@/i18n/use-language';

import { CoverageDiagram } from './live-capture/coverage-diagram';
import type { UseCameraEngine } from './live-capture/engine';
import { WHEEL_ANGLES, WHEEL_POSITIONS, type WheelAngle } from './live-capture/wheels';
import { StationsScreen } from './stations-screen';

type Props = { inspectionId: string; agencyId: string; type: string; returnTo?: string; useEngine: UseCameraEngine };

export function WheelsScreen({ inspectionId, agencyId, type, returnTo, useEngine }: Props) {
  const { t } = useLanguage();
  const wheel = (item: string) => item as WheelAngle;
  return (
    <StationsScreen
      inspectionId={inspectionId}
      agencyId={agencyId}
      kind="face"
      items={WHEEL_ANGLES}
      title={t('inspectionWheels.title')}
      nameOf={(item) => t(`inspectionWheels.wheels.${wheel(item)}`)}
      hintOf={() => t('inspectionWheels.crouch')}
      missingText={(list) => t('inspectionWheels.missing', { list })}
      analysingText={t('inspectionWheels.analysing')}
      allDoneTitle={t('inspectionWheels.allDone')}
      allDoneHint={t('inspectionWheels.allDoneHint')}
      nextLabel={t('inspectionWheels.next')}
      onNext={() => router.replace({ pathname: '/inspection/interieur', params: { inspectionId, agencyId, type, ...(returnTo ? { returnTo } : {}) } })}
      renderPicker={({ covered, provisional, current, size, onPick }) => (
        <CoverageDiagram positions={WHEEL_POSITIONS} covered={covered as WheelAngle[]} provisional={provisional as WheelAngle[]} current={current as WheelAngle | null} size={size} label={(id, state) => `${t(`inspectionWheels.wheels.${id}`)} : ${t(`inspectionWheels.state.${state}`)}`} onPick={(id) => onPick(id)} />
      )}
      useEngine={useEngine}
    />
  );
}
