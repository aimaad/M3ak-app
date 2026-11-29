// Quels côtés sont pris ? À partir de ce que le serveur a reconnu ET de ce qui attend d'être envoyé (on peut continuer hors ligne).
// C'est la FACE RECONNUE par le serveur qui compte (detected_face), pas le côté visé par l'app : on peut donc photographier dans n'importe quel ordre.
// Une photo en attente d'envoi compte « provisoirement » pour le côté visé, jusqu'à ce que le serveur dise ce qu'il voit.
import { asFace, effectiveFace, FACE_OF_ANGLE, type Face } from '../../../../supabase/functions/_shared/inspection-v2';
import type { PendingEvidence } from '../evidence-queue';
import type { PhotoV2 } from '../photo-progress';
import { LIVE_ANGLES, type LiveAngle } from './angles';

export const MAX_ZOOM_PHOTOS = 3;
export const ZOOM_ANGLE = 'detail_zoom';

export type Coverage = {
  /** Côtés confirmés par le serveur. */
  covered: LiveAngle[];
  /** Côtés pris mais pas encore jugés (envoi ou analyse en cours). */
  provisional: LiveAngle[];
  /** Côté visé dont la dernière photo a été refusée, avec la raison (utile en mode guidé). */
  refused: Partial<Record<LiveAngle, string>>;
  /** Côté que le serveur a RECONNU sur la dernière photo acceptée (null si aucune photo reconnue). */
  latestRecognized: LiveAngle | null;
  /** Photos reçues dont le serveur n'a pas pu reconnaître le côté (IA indisponible ou en erreur) : le côté retenu serait seulement celui qui était visé. */
  unrecognized: number;
  /** Identifiant de la dernière photo non reconnue (pour demander au serveur pourquoi). */
  unrecognizedPhotoId: string | null;
  /** La toute dernière photo du serveur a été refusée (et rien de plus récent n'attend) : raison à afficher. */
  latestRefusal: string | null;
  zoomCount: number;
  /** Est-ce la bonne voiture ? Verdict de la DERNIÈRE photo dont la plaque a été lue (null = pas encore de plaque lisible). */
  plate: { status: 'match' | 'close' | 'mismatch'; read: string | null } | null;
};

const angleOfFace = (face: Face): LiveAngle | null => LIVE_ANGLES.find((a) => FACE_OF_ANGLE[a] === face) ?? null;

export function computeCoverage(photos: readonly PhotoV2[], queue: readonly PendingEvidence[], inspectionId: string): Coverage {
  const mine = queue.filter((q) => q.inspectionId === inspectionId);
  const confirmed = new Set<LiveAngle>();
  for (const p of photos) {
    if (p.validation === 'refusee') continue;
    const face = effectiveFace({ angle: p.angle, kind: p.kind, detectedFace: p.detectedFace });
    const angle = face ? angleOfFace(face) : null;
    if (angle) confirmed.add(angle);
  }
  const provisional = new Set<LiveAngle>();
  for (const q of mine) {
    if (q.kind !== 'face') continue;
    const angle = LIVE_ANGLES.find((a) => a === q.angle);
    if (angle && !confirmed.has(angle)) provisional.add(angle);
  }

  const refused: Partial<Record<LiveAngle, string>> = {};
  for (const angle of LIVE_ANGLES) {
    if (confirmed.has(angle) || provisional.has(angle)) continue;
    const ofAngle = photos.filter((p) => p.angle === angle && p.kind === 'face');
    const latest = ofAngle.reduce<PhotoV2 | null>((best, p) => (!best || p.seq > best.seq ? p : best), null);
    if (latest && latest.validation === 'refusee') refused[angle] = latest.rejectReason ?? 'blurry';
  }

  const bodyPhotos = photos.filter((p) => p.kind === 'face' && (LIVE_ANGLES as readonly string[]).includes(p.angle));
  const last = bodyPhotos[bodyPhotos.length - 1];
  const latestRefusal = last && last.validation === 'refusee' && !mine.some((q) => q.kind === 'face') ? (last.rejectReason ?? 'blurry') : null;

  const zoomServer = photos.filter((p) => p.angle === ZOOM_ANGLE && p.validation !== 'refusee').length;
  const zoomQueued = mine.filter((q) => q.angle === ZOOM_ANGLE).length;
  const recognized = bodyPhotos.filter((p) => p.validation === 'valide' && asFace(p.detectedFace));
  const lastOk = recognized[recognized.length - 1];
  const latestRecognized = lastOk ? angleOfFace(asFace(lastOk.detectedFace) as Face) : null;
  // Sans face reconnue (photo non jugée, ou jugée sans pouvoir dire le côté), une fois la file vide : on ne peut que faire confiance au côté visé.
  const unrecognized = mine.some((q) => q.kind === 'face') ? 0 : bodyPhotos.filter((p) => p.validation !== 'refusee' && !asFace(p.detectedFace)).length;
  const unrecognizedList = mine.some((q) => q.kind === 'face') ? [] : bodyPhotos.filter((p) => p.validation !== 'refusee' && !asFace(p.detectedFace));
  const unrecognizedPhotoId = unrecognizedList[unrecognizedList.length - 1]?.id ?? null;
  // Les photos arrivent dans l'ordre du serveur : la dernière plaque lue fait foi (une voiture voisine dans le décor ne doit pas rester l'alerte finale).
  const lastPlate = [...bodyPhotos].reverse().find((p) => p.plateCheck);
  const plate = lastPlate?.plateCheck ? { status: lastPlate.plateCheck, read: lastPlate.plateRead ?? null } : null;
  return { plate, covered: LIVE_ANGLES.filter((a) => confirmed.has(a)), latestRecognized, unrecognized, unrecognizedPhotoId, provisional: LIVE_ANGLES.filter((a) => provisional.has(a)), refused, latestRefusal, zoomCount: Math.min(MAX_ZOOM_PHOTOS, zoomServer + zoomQueued) };
}

/** Côtés qui comptent pour l'avancement : confirmés + en attente (on peut continuer hors ligne). */
export const progressAngles = (c: Pick<Coverage, 'covered' | 'provisional'>): LiveAngle[] => LIVE_ANGLES.filter((a) => c.covered.includes(a) || c.provisional.includes(a));

/** Côtés encore à prendre, dans l'ordre du tour (pour dire à l'employé ce qu'il manque). */
export const missingAngles = (c: Pick<Coverage, 'covered' | 'provisional'>): LiveAngle[] => LIVE_ANGLES.filter((a) => !c.covered.includes(a) && !c.provisional.includes(a));
