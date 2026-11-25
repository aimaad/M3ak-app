// Zones et types proposés pour l'ajout d'un dommage à la main (vocabulaire identique à celui de l'analyse et de la base).
/** Carte vue de dessus, avant en haut : 7 rangées × 3 colonnes (gauche de la voiture à gauche de l'écran). */
export const MAP_ROWS: readonly (readonly [string, string, string])[] = [
  ['jante_avant_gauche', 'pare_choc_avant', 'jante_avant_droit'],
  ['aile_avant_gauche', 'capot', 'aile_avant_droit'],
  ['retroviseur_gauche', 'pare_brise', 'retroviseur_droit'],
  ['portiere_avant_gauche', 'toit', 'portiere_avant_droit'],
  ['portiere_arriere_gauche', 'lunette_arriere', 'portiere_arriere_droit'],
  ['aile_arriere_gauche', 'coffre', 'aile_arriere_droit'],
  ['jante_arriere_gauche', 'pare_choc_arriere', 'jante_arriere_droit'],
];
export const OTHER_ZONES = ['calandre', 'phare_avant', 'feu_arriere', 'bas_de_caisse', 'vitre', 'tableau_de_bord', 'coffre_interieur', 'interieur', 'autre'] as const;
export const DAMAGE_TYPES = ['rayure', 'bosse', 'eclat', 'fissure', 'jante_frottee', 'tache', 'brulure', 'piece_manquante'] as const;
