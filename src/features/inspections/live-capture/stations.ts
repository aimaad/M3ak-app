// Séries de photos à faire dans l'ordre qu'on veut (les 4 roues, les 4 vues de l'intérieur) : quelles sont prises, laquelle photographier ensuite. Logique pure.
import type { PendingEvidence } from '../evidence-queue';
import type { PhotoV2 } from '../photo-progress';

export type StationCoverage<T extends string = string> = { covered: T[]; provisional: T[]; refused: Partial<Record<T, string>> };

/** Pour chaque station, seule la DERNIÈRE photo compte : refusée par le serveur = à reprendre ; en attente d'envoi = prise provisoirement. */
export function computeStationCoverage<T extends string>(photos: readonly PhotoV2[], queue: readonly PendingEvidence[], inspectionId: string, angles: readonly T[], kind: string): StationCoverage<T> {
  const mine = queue.filter((q) => q.inspectionId === inspectionId && q.kind === kind);
  const covered: T[] = [];
  const provisional: T[] = [];
  const refused: Partial<Record<T, string>> = {};
  for (const angle of angles) {
    const server = photos.filter((p) => p.angle === angle && p.kind === kind);
    const latest = server.reduce<PhotoV2 | null>((best, p) => (!best || p.seq > best.seq ? p : best), null);
    const queuedSeq = mine.filter((q) => q.angle === angle).reduce((m, q) => Math.max(m, q.seq), 0);
    if (queuedSeq > (latest?.seq ?? 0)) provisional.push(angle);
    else if (latest && latest.validation !== 'refusee') covered.push(angle);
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
