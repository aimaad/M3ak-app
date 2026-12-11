import { plateText } from './fleet-card';

/** Isolats de sens d'écriture : la plaque reste dans l'ordre gauche → droite, même au milieu d'un texte arabe ou d'un PDF. */
export const LRI = '⁦';
export const PDI = '⁩';

/**
 * « 8921 | ب | 14 » toujours dans cet ordre (jamais « ب | 14 | 8921 »), quel que soit le sens du texte autour.
 * À utiliser partout où une plaque est écrite dans une phrase ou un document ; les cadres de plaque (`CompactPlate`) forcent déjà gauche → droite.
 * Une plaque vide reste vide.
 */
export function isolatePlate(raw: string | null | undefined): string {
  const text = plateText(raw ?? '');
  return text ? `${LRI}${text}${PDI}` : '';
}
