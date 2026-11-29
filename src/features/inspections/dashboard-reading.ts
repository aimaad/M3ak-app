// Kilométrage et carburant lus par l'IA sur la photo du tableau de bord : servent à PRÉREMPLIR le formulaire, l'employé vérifie et corrige. Logique pure.
import { effectiveInteriorAngle } from './interior-view';
import type { PhotoV2 } from './photo-progress';

export type DashboardReading = { km: number | null; fuel: number | null };

/** Lecture de la dernière photo de tableau de bord non refusée qui a donné au moins une valeur (null si rien n'a été lu). */
export function latestDashboardReading(photos: readonly PhotoV2[]): DashboardReading | null {
  // Photo du tableau de bord = celle que l'IA a RECONNUE comme telle (même si l'employé la visait sous une autre vue).
  const dashboard = photos.filter((p) => effectiveInteriorAngle(p) === 'tableau_de_bord' && p.validation !== 'refusee');
  for (let i = dashboard.length - 1; i >= 0; i--) {
    const { readOdometer: km = null, readFuel: fuel = null } = dashboard[i];
    if (km !== null || fuel !== null) return { km, fuel };
  }
  return null;
}

export type Cleanliness = 'propre' | 'sale' | 'tres_sale';
const RANK: Record<Cleanliness, number> = { propre: 0, sale: 1, tres_sale: 2 };

/** Niveau le plus fréquent ; à égalité, le plus sale (on préfère signaler). Null si aucune photo n'a donné d'avis. */
export function majorityCleanliness(levels: readonly (Cleanliness | null | undefined)[]): Cleanliness | null {
  const counts: Record<Cleanliness, number> = { propre: 0, sale: 0, tres_sale: 0 };
  for (const level of levels) if (level) counts[level] += 1;
  const known = (Object.keys(counts) as Cleanliness[]).filter((l) => counts[l] > 0);
  if (known.length === 0) return null;
  return known.sort((a, b) => counts[b] - counts[a] || RANK[b] - RANK[a])[0];
}

/** Niveau le plus sale vu sur l'une des photos. Null si aucune photo n'a donné d'avis. */
export function dirtiestCleanliness(levels: readonly (Cleanliness | null | undefined)[]): Cleanliness | null {
  let worst: Cleanliness | null = null;
  for (const level of levels) if (level && (worst === null || RANK[level] > RANK[worst])) worst = level;
  return worst;
}

/**
 * Propreté suggérée d'après les photos : extérieur = faces du tour (niveau le plus fréquent) ; intérieur = photos de l'intérieur, où UNE seule photo sale suffit
 * (un coussin taché sur 4 photos reste une saleté : la majorité l'aurait masquée). À l'employé de confirmer ou corriger.
 */
export function suggestCleanliness(photos: readonly PhotoV2[]): { exterior: Cleanliness | null; interior: Cleanliness | null } {
  const ok = photos.filter((p) => p.validation !== 'refusee');
  return {
    exterior: majorityCleanliness(ok.filter((p) => p.kind === 'face' && !p.angle.startsWith('jante_')).map((p) => p.readCleanliness)),
    interior: dirtiestCleanliness(ok.filter((p) => p.kind === 'interior').map((p) => p.readCleanliness)),
  };
}
