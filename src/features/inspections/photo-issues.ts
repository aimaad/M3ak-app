// Bilan des photos à la FIN de l'inspection : lesquelles sont refusées par le serveur (ou manquent), pour les refaire rapidement avant de lancer l'analyse. Logique pure.
import { ANGLE_OF_INTERIOR, INTERIOR_SHOTS } from '../../../supabase/functions/_shared/inspection-v2';
import type { PendingEvidence } from './evidence-queue';
import type { StagePolicy } from './inspection-stages';
import { LIVE_ANGLES } from './live-capture/angles';
import { computeCoverage } from './live-capture/coverage';
import { computeStationCoverage } from './live-capture/stations';
import { WHEEL_ANGLES } from './live-capture/wheels';
import type { PhotoV2 } from './photo-progress';

export const INTERIOR_ANGLES: readonly string[] = INTERIOR_SHOTS.map((shot) => ANGLE_OF_INTERIOR[shot]);

export type PhotoIssue = {
  stage: 'body' | 'wheels' | 'interior';
  /** Angle à refaire. */
  angle: string;
  /** `refused` : le serveur a refusé la photo (raison dans `reason`) ; `missing` : aucune photo valide pour cet élément. */
  kind: 'refused' | 'missing';
  reason: string | null;
};

/** Photos à refaire, dans l'ordre : carrosserie, roues, intérieur (seulement les parties actives). Les photos encore en route ne sont pas des problèmes. */
export function inspectionIssues({ photos, queue, inspectionId, stages, withInteriorPhotos }: { photos: readonly PhotoV2[]; queue: readonly PendingEvidence[]; inspectionId: string; stages: StagePolicy; withInteriorPhotos: boolean }): PhotoIssue[] {
  const issues: PhotoIssue[] = [];
  if (stages.inspectBody) {
    const c = computeCoverage(photos, queue, inspectionId);
    for (const angle of LIVE_ANGLES) {
      if (c.covered.includes(angle) || c.provisional.includes(angle)) continue;
      issues.push({ stage: 'body', angle, kind: c.refused[angle] ? 'refused' : 'missing', reason: c.refused[angle] ?? null });
    }
  }
  if (stages.inspectWheels) {
    const c = computeStationCoverage(photos, queue, inspectionId, WHEEL_ANGLES, 'face');
    for (const angle of WHEEL_ANGLES) {
      if (c.covered.includes(angle) || c.provisional.includes(angle)) continue;
      issues.push({ stage: 'wheels', angle, kind: c.refused[angle] ? 'refused' : 'missing', reason: c.refused[angle] ?? null });
    }
  }
  if (stages.inspectInterior && withInteriorPhotos) {
    const c = computeStationCoverage(photos, queue, inspectionId, INTERIOR_ANGLES, 'interior');
    for (const angle of INTERIOR_ANGLES) {
      if (c.covered.includes(angle) || c.provisional.includes(angle)) continue;
      issues.push({ stage: 'interior', angle, kind: c.refused[angle] ? 'refused' : 'missing', reason: c.refused[angle] ?? null });
    }
  }
  return issues;
}

/** Itinéraire pour refaire UNE photo : l'écran de la série, ouvert directement sur cet élément ; il revient au bilan juste après la prise. */
export function redoRoute(issue: Pick<PhotoIssue, 'stage'>): '/inspection/tour' | '/inspection/roues' | '/inspection/interieur' {
  return issue.stage === 'body' ? '/inspection/tour' : issue.stage === 'wheels' ? '/inspection/roues' : '/inspection/interieur';
}

/** Photos coincées dans la file d'envoi (trop d'échecs) pour cette inspection. */
export const stuckUploads = (queue: readonly PendingEvidence[], inspectionId: string): number => queue.filter((q) => q.inspectionId === inspectionId && q.blocked).length;
