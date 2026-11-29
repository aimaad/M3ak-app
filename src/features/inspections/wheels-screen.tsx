// Les 4 roues (jante + pneu) : série de photos dans l'ordre qu'on veut, avec le schéma des roues pour choisir (voir stations-screen.tsx).
import { router } from 'expo-router';
import { useEffect, useState } from 'react';

import { getDeparturePolicy } from '@/features/rentals/departure-api';
import { useLanguage } from '@/i18n/use-language';

import { ALL_STAGES, nextStep, type StagePolicy } from './inspection-stages';
import { CoverageDiagram } from './live-capture/coverage-diagram';
import type { UseCameraEngine } from './live-capture/engine';
import { WHEEL_ANGLES, WHEEL_POSITIONS, type WheelAngle } from './live-capture/wheels';
import { StationsScreen } from './stations-screen';

type Props = { inspectionId: string; agencyId: string; type: string; returnTo?: string; useEngine: UseCameraEngine; retake?: string };

export function WheelsScreen({ inspectionId, agencyId, type, returnTo, useEngine, retake }: Props) {
  const { t } = useLanguage();
  const wheel = (item: string) => item as WheelAngle;
  // Parties de l'inspection choisies par le propriétaire : l'intérieur peut être sans photos.
  const [stages, setStages] = useState<StagePolicy>(ALL_STAGES);
  useEffect(() => {
    let cancelled = false;
    void getDeparturePolicy(agencyId).then((p) => { if (!cancelled) setStages(p); }).catch(() => undefined);
    return () => { cancelled = true; };
  }, [agencyId]);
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
      onNext={() => { const step = nextStep('wheels', stages); router.replace({ pathname: step.route, params: { inspectionId, agencyId, type, photos: step.photos ? '1' : '0', ...(returnTo ? { returnTo } : {}) } }); }}
      renderPicker={({ covered, provisional, current, size, onPick }) => (
        <CoverageDiagram positions={WHEEL_POSITIONS} covered={covered as WheelAngle[]} provisional={provisional as WheelAngle[]} current={current as WheelAngle | null} size={size} label={(id, state) => `${t(`inspectionWheels.wheels.${id}`)} : ${t(`inspectionWheels.state.${state}`)}`} onPick={(id) => onPick(id)} />
      )}
      useEngine={useEngine}
      retake={retake}
    />
  );
}
