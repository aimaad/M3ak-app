// « Est-ce la bonne voiture ? » : ce que l'écran affiche selon le verdict de la plaque et la confirmation de l'employé. Logique pure.
import type { Coverage } from './coverage';

export type PlateBanner = 'none' | 'verified' | 'close' | 'mismatch' | 'confirmed';

/**
 * - `verified` : la plaque lue correspond (pastille verte) ;
 * - `close` : un chiffre de différence, lecture probablement erronée (conseil discret) ;
 * - `mismatch` : peut-être une autre voiture : alerte, l'employé doit confirmer que c'est la bonne ;
 * - `confirmed` : l'employé a confirmé que c'est la bonne voiture (rappel discret, tracé).
 */
export function plateBanner(plate: Coverage['plate'], overridden: boolean): PlateBanner {
  if (!plate) return 'none';
  if (plate.status === 'match') return 'verified';
  if (plate.status === 'close') return 'close';
  return overridden ? 'confirmed' : 'mismatch';
}
