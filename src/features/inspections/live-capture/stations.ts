// Séries de photos à faire dans l'ordre qu'on veut (les 4 roues, les 4 vues de l'intérieur) : quelles sont prises, laquelle photographier ensuite. Logique pure.
import type { PendingEvidence } from '../evidence-queue';
import type { PhotoV2 } from '../photo-progress';

export type StationCoverage<T extends string = string> = { covered: T[]; provisional: T[]; refused: Partial<Record<T, string>> };

/**
 * Pour chaque station, seule la DERNIÈRE photo compte (dans l'ordre du serveur) : refusée = à reprendre ; en attente d'envoi = prise provisoirement.
 * `effectiveAngle` : à quelle station la photo appartient VRAIMENT (vue reconnue par l'IA) ; par défaut, l'angle visé.
 */
export function computeStationCoverage<T extends string>(photos: readonly PhotoV2[], queue: readonly PendingEvidence[], inspectionId: string, angles: readonly T[], kind: string, effectiveAngle: (photo: PhotoV2) => string | null = (p) => p.angle): StationCoverage<T> {
  const mine = queue.filter((q) => q.inspectionId === inspectionId && q.kind === kind);
  const covered: T[] = [];
  const provisional: T[] = [];
  const refused: Partial<Record<T, string>> = {};
  for (const angle of angles) {
    const server = photos.filter((p) => p.kind === kind && effectiveAngle(p) === angle);
    const latest = server[server.length - 1] ?? null;
    const queued = mine.some((q) => q.angle === angle);
    if (latest && latest.validation !== 'refusee') covered.push(angle);
    else if (queued) provisional.push(angle);
    else if (latest) refused[angle] = latest.rejectReason ?? 'blurry';
  }
  return { covered, provisional, refused };
}

/** Station à photographier : celle que l'employé a choisie, sinon la première qui manque (null = toutes prises). */
export function nextStation<T extends string>(angles: readonly T[], c: Pick<StationCoverage<T>, 'covered' | 'provisional'>, selected: T | null): T | null {
  if (selected) return selected;
  return angles.find((a) => !c.covered.includes(a) && !c.provisional.includes(a)) ?? null;
}

export const missingStations = <T extends string>(angles: readonly T[], c: Pick<StationCoverage<T>, 'covered' | 'provisional'>): T[] => angles.filter((a) => !c.covered.includes(a) && !c.provisional.includes(a));
