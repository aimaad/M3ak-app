// Contrat de départ rempli automatiquement à partir de l'inspection (kilométrage, carburant, carte des dommages).
import type { AccessoryKey, VehicleCondition } from '@/features/contracts/types';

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

export type EquipmentStatus = 'present' | 'missing';
export const EQUIPMENT_LABELS: Record<string, string> = {
  roue_secours: 'Roue de secours', triangle_gilet: 'Triangle + gilet', cric: 'Cric', extincteur: 'Extincteur',
  autoradio_gps: 'Autoradio / GPS', chargeur: 'Chargeur', carte_grise_vehicule: 'Carte grise', assurance_vehicule: "Attestation d'assurance",
};
const CLEAN_LABEL: Record<string, string> = { propre: 'propre', sale: 'sale', tres_sale: 'très sale' };

/** Ce que l'inspection a constaté, écrit pour le contrat (signé par le client) : équipements présents et manquants, propreté, odeur de tabac. */
export function inspectionStateValues(input: {
  equipment: Record<string, string> | null | undefined;
  /** Noms des équipements de l'agence (liste gérée par le propriétaire) ; à défaut, les noms par défaut. */
  labels?: Record<string, string>;
  cleanlinessInterior: string | null | undefined;
  cleanlinessExterior: string | null | undefined;
  smokeOdor: boolean | null | undefined;
}): Record<string, string> {
  const values: Record<string, string> = {};
  const equipment = input.equipment ?? {};
  const known = new Set([...Object.keys(input.labels ?? {}), ...Object.keys(EQUIPMENT_LABELS)]);
  const keys = [...Object.keys(equipment).filter((k) => known.has(k)), ...Object.keys(equipment).filter((k) => !known.has(k))];
  const lines = [...new Set(keys)]
    .filter((key) => equipment[key] === 'present' || equipment[key] === 'missing')
    .map((key) => `${input.labels?.[key] ?? EQUIPMENT_LABELS[key] ?? key} : ${equipment[key] === 'present' ? 'présent' : 'MANQUANT'}`);
  if (lines.length > 0) values.equipements_depart = lines.join('\n');
  const clean = [
    input.cleanlinessInterior && CLEAN_LABEL[input.cleanlinessInterior] ? `Intérieur ${CLEAN_LABEL[input.cleanlinessInterior]}` : null,
    input.cleanlinessExterior && CLEAN_LABEL[input.cleanlinessExterior] ? `Extérieur ${CLEAN_LABEL[input.cleanlinessExterior]}` : null,
  ].filter(Boolean);
  if (clean.length > 0) values.proprete_depart = clean.join(' · ');
  if (input.smokeOdor === true || input.smokeOdor === false) values.odeur_tabac_depart = input.smokeOdor ? 'Oui' : 'Non';
  return values;
}

const LEGACY_ACCESSORY: Record<string, AccessoryKey> = {
  roue_secours: 'roue_secours', triangle: 'triangle_gilet', gilet: 'triangle_gilet', cric: 'cric', extincteur: 'extincteur', carte_grise: 'carte_grise_vehicule',
  attestation_assurance: 'assurance_vehicule', gps: 'autoradio_gps', chargeur_cable: 'chargeur',
};
/** Équipements présents → anciens « accessoires » du contrat (les contrats et les anciens écrans connaissent encore cette liste fermée). */
export function toLegacyAccessories(equipment: Record<string, string> | null | undefined): AccessoryKey[] {
  const out = new Set<AccessoryKey>();
  for (const [key, status] of Object.entries(equipment ?? {})) if (status === 'present' && LEGACY_ACCESSORY[key]) out.add(LEGACY_ACCESSORY[key]);
  return [...out];
}
