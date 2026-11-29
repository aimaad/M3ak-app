/**
 * Équipements à vérifier dans une inspection. Au départ : toute la liste de l'agence. Au retour : seulement ce qui a été REMIS au départ
 * (relevé « présent »), car un équipement qui n'était pas là au départ ne peut pas manquer au retour. Si le départ n'a rien relevé
 * (intérieur désactivé, ancien contrat), on ne sait pas : toute la liste est proposée.
 */
export function equipmentToCheck<T extends { key: string }>(list: readonly T[], type: string, atDeparture: Record<string, string> | null | undefined): T[] {
  if (type !== 'retour' || !atDeparture || Object.keys(atDeparture).length === 0) return [...list];
  return list.filter((item) => atDeparture[item.key] === 'present');
}
