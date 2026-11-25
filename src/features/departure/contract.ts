// Contrat de départ rempli automatiquement à partir de l'inspection (kilométrage, carburant, carte des dommages).
import type { VehicleCondition } from '@/features/contracts/types';

import type { DamageLine } from './api';

/** Carburant relevé en huitièmes (0 à 8) → pourcentage utilisé par les contrats et les locations. */
export const eighthsToPercent = (eighths: number | null | undefined): number | null =>
  eighths === null || eighths === undefined || !Number.isFinite(eighths) ? null : Math.max(0, Math.min(100, Math.round(eighths * 12.5)));

/** État général pour le contrat, déduit de la carte des dommages : aucun dommage « bon » ; un dommage grave ou 4 et plus « mauvais » ; sinon « moyen ». */
export function conditionFromDamages(lines: Pick<DamageLine, 'gravite'>[]): VehicleCondition {
  if (lines.length === 0) return 'bon';
  if (lines.some((l) => l.gravite === 'grave') || lines.length >= 4) return 'mauvais';
  return 'moyen';
}

/** Une ligne lisible par dommage, triée pour que deux lectures identiques donnent le même texte (comparaison avant remplacement du contrat). */
export function damageTexts(lines: DamageLine[], label: (zone: string, type: string, gravite: string) => string): string[] {
  return lines.map((l) => label(l.zone, l.type, l.gravite)).sort((a, b) => a.localeCompare(b));
}
