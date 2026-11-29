// Les 4 roues (jante + pneu) : positions sur le schéma, et couverture (cas particulier des séries de photos, voir stations.ts). Logique pure.
import { WHEELS } from '../../../../supabase/functions/_shared/inspection-v2';
import type { PendingEvidence } from '../evidence-queue';
import type { PhotoV2 } from '../photo-progress';
import { computeStationCoverage, missingStations, nextStation, type StationCoverage } from './stations';

export const WHEEL_ANGLES = WHEELS;
export type WheelAngle = (typeof WHEEL_ANGLES)[number];

/** Position des roues sur le schéma (voiture vue du dessus, avant en haut). */
export const WHEEL_POSITIONS: Record<WheelAngle, { x: number; y: number }> = {
  jante_avant_gauche: { x: 20, y: 26 },
  jante_avant_droit: { x: 80, y: 26 },
  jante_arriere_gauche: { x: 20, y: 74 },
  jante_arriere_droit: { x: 80, y: 74 },
};

export type WheelCoverage = StationCoverage<WheelAngle>;
export const computeWheelCoverage = (photos: readonly PhotoV2[], queue: readonly PendingEvidence[], inspectionId: string): WheelCoverage => computeStationCoverage(photos, queue, inspectionId, WHEEL_ANGLES, 'face');
export const nextWheel = (c: Pick<WheelCoverage, 'covered' | 'provisional'>, selected: WheelAngle | null): WheelAngle | null => nextStation(WHEEL_ANGLES, c, selected);
export const missingWheels = (c: Pick<WheelCoverage, 'covered' | 'provisional'>): WheelAngle[] => missingStations(WHEEL_ANGLES, c);
