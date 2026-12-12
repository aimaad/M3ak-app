import type { SettlementLine } from './api';

export type LateCoverage = { late: number; caution: number; covered: boolean; left: number; due: number };

/**
 * Retour en retard : la caution couvre-t-elle le retard ? Le montant du retard vient des lignes de la retenue calculées par le serveur
 * (règle du propriétaire : à l'heure / par jour / prolongation), jamais recalculé ici. Les lignes retirées ou désactivées ne comptent pas.
 * Renvoie null quand il n'y a pas de retard à facturer.
 */
export function lateCoverage(lines: SettlementLine[], caution: number): LateCoverage | null {
  const late = Math.round(lines.filter((l) => (l.kind === 'retard' || l.kind === 'prolongation') && l.enabled && !l.removed).reduce((sum, l) => sum + l.amount, 0) * 100) / 100;
  if (late <= 0) return null;
  const c = Math.max(0, caution);
  const covered = late <= c;
  return { late, caution: c, covered, left: covered ? Math.round((c - late) * 100) / 100 : 0, due: covered ? 0 : Math.round((late - c) * 100) / 100 };
}
