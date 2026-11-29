import type { Damage } from './damages';

/** Une ligne lisible pour le contrat : « Portière arrière droite — Rayure (Moyen) : rayure profonde de 12 cm ». */
export function damageLine(damage: Pick<Damage, 'zone' | 'type' | 'gravite' | 'description'>, t: (key: string) => string): string {
  const head = `${t(`inspection.analysis.zonesLabel.${damage.zone}`)} — ${t(`inspection.analysis.types.${damage.type}`)} (${t(`inspection.analysis.damages.severity.${damage.gravite}`)})`;
  return damage.description?.trim() ? `${head} : ${damage.description.trim()}` : head;
}

/** Libellé d'un dommage de l'inspection v2 (analyse IA décidée par l'employé) : « Portière avant gauche — Rayure (Moyenne) ». */
export function findingLine(finding: { zone: string; type: string; gravite: string }, t: (key: string) => string): string {
  return `${t(`inspection.analysis.zonesLabel.${finding.zone}`)} — ${t(`inspectionManual.types.${finding.type}`)} (${t(`retour.etat.severities.${finding.gravite}`)})`;
}

/** Dommages proposables pour le contrat : ceux que l'employé a confirmés à l'inspection de départ. */
export function contractDamageCandidates<T extends Pick<Damage, 'statut' | 'dansContrat'>>(damages: T[]): T[] {
  return damages.filter((damage) => damage.statut === 'confirme');
}
