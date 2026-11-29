// Quels angles sont pris ? À partir de ce que le serveur a reçu ET de ce qui attend d'être envoyé (on peut continuer hors ligne).
// Pour un angle, seule la DERNIÈRE photo compte : si elle est refusée par le serveur, l'angle redevient « à reprendre ».
import type { PendingEvidence } from '../evidence-queue';
import type { PhotoV2 } from '../photo-progress';
import { LIVE_ANGLES, type LiveAngle } from './angles';

export const MAX_ZOOM_PHOTOS = 3;
export const ZOOM_ANGLE = 'detail_zoom';

export type Coverage = { covered: LiveAngle[]; refused: Partial<Record<LiveAngle, string>>; zoomCount: number };

export function computeCoverage(photos: readonly PhotoV2[], queue: readonly PendingEvidence[], inspectionId: string): Coverage {
  const covered: LiveAngle[] = [];
  const refused: Partial<Record<LiveAngle, string>> = {};
  const mine = queue.filter((q) => q.inspectionId === inspectionId);
  for (const angle of LIVE_ANGLES) {
    const server = photos.filter((p) => p.angle === angle && p.kind === 'face');
    const queued = mine.filter((q) => q.angle === angle && q.kind === 'face');
    const latestServer = server.reduce<PhotoV2 | null>((best, p) => (!best || p.seq > best.seq ? p : best), null);
    const latestQueuedSeq = queued.reduce((m, q) => Math.max(m, q.seq), 0);
    // Une photo en attente plus récente que la dernière photo du serveur prend le pas (le serveur ne l'a pas encore jugée).
    if (latestQueuedSeq > (latestServer?.seq ?? 0)) covered.push(angle);
    else if (latestServer && latestServer.validation !== 'refusee') covered.push(angle);
    else if (latestServer) refused[angle] = latestServer.rejectReason ?? 'blurry';
  }
  const zoomServer = photos.filter((p) => p.angle === ZOOM_ANGLE && p.validation !== 'refusee').length;
  const zoomQueued = mine.filter((q) => q.angle === ZOOM_ANGLE).length;
  return { covered, refused, zoomCount: Math.min(MAX_ZOOM_PHOTOS, zoomServer + zoomQueued) };
}
