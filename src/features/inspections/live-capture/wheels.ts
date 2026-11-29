// Les 4 roues (jante + pneu) : quelles roues sont prises, laquelle photographier ensuite. Logique pure.
import { WHEELS } from '../../../../supabase/functions/_shared/inspection-v2';
import type { PendingEvidence } from '../evidence-queue';
import type { PhotoV2 } from '../photo-progress';

export const WHEEL_ANGLES = WHEELS;
export type WheelAngle = (typeof WHEEL_ANGLES)[number];

/** Position des roues sur le schéma (voiture vue du dessus, avant en haut). */
export const WHEEL_POSITIONS: Record<WheelAngle, { x: number; y: number }> = {
  jante_avant_gauche: { x: 20, y: 26 },
  jante_avant_droit: { x: 80, y: 26 },
  jante_arriere_gauche: { x: 20, y: 74 },
  jante_arriere_droit: { x: 80, y: 74 },
};

export type WheelCoverage = { covered: WheelAngle[]; provisional: WheelAngle[]; refused: Partial<Record<WheelAngle, string>> };

/** Pour chaque roue, seule la DERNIÈRE photo compte : refusée par le serveur = à reprendre ; en attente d'envoi = prise provisoirement. */
export function computeWheelCoverage(photos: readonly PhotoV2[], queue: readonly PendingEvidence[], inspectionId: string): WheelCoverage {
  const mine = queue.filter((q) => q.inspectionId === inspectionId && q.kind === 'face');
  const covered: WheelAngle[] = [];
  const provisional: WheelAngle[] = [];
  const refused: Partial<Record<WheelAngle, string>> = {};
  for (const wheel of WHEEL_ANGLES) {
    const server = photos.filter((p) => p.angle === wheel && p.kind === 'face');
    const latest = server.reduce<PhotoV2 | null>((best, p) => (!best || p.seq > best.seq ? p : best), null);
    const queuedSeq = mine.filter((q) => q.angle === wheel).reduce((m, q) => Math.max(m, q.seq), 0);
    if (queuedSeq > (latest?.seq ?? 0)) provisional.push(wheel);
    else if (latest && latest.validation !== 'refusee') covered.push(wheel);
    else if (latest) refused[wheel] = latest.rejectReason ?? 'blurry';
  }
  return { covered, provisional, refused };
}

/** Roue à photographier : celle que l'employé a choisie, sinon la première qui manque (null = les 4 sont prises). */
export function nextWheel(c: Pick<WheelCoverage, 'covered' | 'provisional'>, selected: WheelAngle | null): WheelAngle | null {
  if (selected) return selected;
  return WHEEL_ANGLES.find((w) => !c.covered.includes(w) && !c.provisional.includes(w)) ?? null;
}

export const missingWheels = (c: Pick<WheelCoverage, 'covered' | 'provisional'>): WheelAngle[] => WHEEL_ANGLES.filter((w) => !c.covered.includes(w) && !c.provisional.includes(w));
