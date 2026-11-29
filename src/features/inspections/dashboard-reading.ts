// Kilométrage et carburant lus par l'IA sur la photo du tableau de bord : servent à PRÉREMPLIR le formulaire, l'employé vérifie et corrige. Logique pure.
import type { PhotoV2 } from './photo-progress';

export type DashboardReading = { km: number | null; fuel: number | null };

/** Lecture de la dernière photo de tableau de bord non refusée qui a donné au moins une valeur (null si rien n'a été lu). */
export function latestDashboardReading(photos: readonly PhotoV2[]): DashboardReading | null {
  const dashboard = photos.filter((p) => p.angle === 'tableau_de_bord' && p.kind === 'interior' && p.validation !== 'refusee');
  for (let i = dashboard.length - 1; i >= 0; i--) {
    const { readOdometer: km = null, readFuel: fuel = null } = dashboard[i];
    if (km !== null || fuel !== null) return { km, fuel };
  }
  return null;
}
