// Guidage du « Tour de la voiture » : logique PURE (aucune API du téléphone), donc testable.
// Le gyroscope donne un cap relatif (yaw, en degrés) ; la face reconnue par le serveur le recale quand il dérive.
import { FACES, PHOTOS_PER_FACE, type Face } from '../../../supabase/functions/_shared/inspection-v2';

export const FACE_STEP_DEG = 360 / FACES.length;
/** Tolérance autour du centre d'une face pour déclencher la prise de vue. */
export const FACE_WINDOW_DEG = 18;
/** Au-delà de cette vitesse de rotation (°/s) le cliché sera flou : on demande de ralentir. */
export const MAX_ROTATION_DPS = 35;
/** Durée minimale de stabilité avant une prise automatique (ms). */
export const STABLE_MS = 350;

export type TourProgress = Record<Face, number>;
export const emptyProgress = (): TourProgress => Object.fromEntries(FACES.map((f) => [f, 0])) as TourProgress;

export const normalizeDeg = (deg: number): number => ((deg % 360) + 360) % 360;
/** Écart signé le plus court entre deux caps, dans ]-180 ; 180]. */
export function angleDiff(a: number, b: number): number {
  const d = normalizeDeg(a - b);
  return d > 180 ? d - 360 : d;
}

/** Cap (relatif au cap de la face « avant ») au centre de chaque face. `direction` = +1 si le cap augmente en tournant autour de la voiture dans le sens du tour. */
export function faceCenter(face: Face, direction: 1 | -1 = 1): number {
  return normalizeDeg(FACES.indexOf(face) * FACE_STEP_DEG * direction);
}

/** Face la plus proche d'un cap relatif et écart (signé) avec son centre. */
export function faceFromYaw(relativeYaw: number, direction: 1 | -1 = 1): { face: Face; offsetDeg: number } {
  let best: Face = FACES[0];
  let bestAbs = Infinity;
  let bestOffset = 0;
  for (const face of FACES) {
    const offset = angleDiff(relativeYaw, faceCenter(face, direction));
    if (Math.abs(offset) < bestAbs) { best = face; bestAbs = Math.abs(offset); bestOffset = offset; }
  }
  return { face: best, offsetDeg: bestOffset };
}

/** Prochaine face à photographier : la première, dans l'ordre du tour, qui n'a pas ses 3 photos validées. */
export function nextFace(progress: TourProgress): Face | null {
  return FACES.find((f) => progress[f] < PHOTOS_PER_FACE) ?? null;
}
export const isTourComplete = (progress: TourProgress): boolean => nextFace(progress) === null;
export const greenFaces = (progress: TourProgress): Face[] => FACES.filter((f) => progress[f] >= PHOTOS_PER_FACE);

/** Prise de vue enregistrée par le serveur : valide une photo pour la face reconnue (qui prime sur le gyroscope). */
export function recordValidated(progress: TourProgress, face: Face): TourProgress {
  return { ...progress, [face]: Math.min(PHOTOS_PER_FACE, progress[face] + 1) };
}

/** Recale le cap : si le serveur reconnaît une autre face que celle prévue par le gyroscope, on déplace le zéro de la différence. */
export function correctedYawOffset(currentOffset: number, relativeYaw: number, serverFace: Face, direction: 1 | -1 = 1): number {
  const diff = angleDiff(faceCenter(serverFace, direction), relativeYaw + currentOffset);
  return normalizeDeg(currentOffset + diff);
}

export type Sensors = { relativeYaw: number; rotationDps: number; stableMs: number; lightOk: boolean };
export type GuidanceKey =
  | 'tour.done' | 'tour.slowDown' | 'tour.tooDark' | 'tour.holdStill' | 'tour.capturing' | 'tour.moveToFace' | 'tour.crouchWheel';
export type Guidance = { key: GuidanceKey; face: Face | null; offsetDeg: number; shouldCapture: boolean };

/** Message à afficher et décision de prise de vue automatique. Le texte lui-même vient de l'i18n (clé + face). */
export function guide(progress: TourProgress, sensors: Sensors, options: { direction?: 1 | -1; yawOffset?: number } = {}): Guidance {
  const target = nextFace(progress);
  if (!target) return { key: 'tour.done', face: null, offsetDeg: 0, shouldCapture: false };
  const direction = options.direction ?? 1;
  const yaw = normalizeDeg(sensors.relativeYaw + (options.yawOffset ?? 0));
  const offsetDeg = angleDiff(faceCenter(target, direction), yaw);
  const inWindow = Math.abs(offsetDeg) <= FACE_WINDOW_DEG;
  if (sensors.rotationDps > MAX_ROTATION_DPS) return { key: 'tour.slowDown', face: target, offsetDeg, shouldCapture: false };
  if (!inWindow) return { key: 'tour.moveToFace', face: target, offsetDeg, shouldCapture: false };
  if (!sensors.lightOk) return { key: 'tour.tooDark', face: target, offsetDeg, shouldCapture: false };
  if (sensors.stableMs < STABLE_MS) return { key: 'tour.holdStill', face: target, offsetDeg, shouldCapture: false };
  return { key: 'tour.capturing', face: target, offsetDeg, shouldCapture: true };
}

/** Sans IA (hors ligne ou service indisponible) : plus de reconnaissance de face, on passe en mode manuel (gyroscope seul, validation à la main). */
export function manualMode(aiAvailable: boolean): { autoCapture: boolean; serverValidation: boolean } {
  return { autoCapture: aiAvailable, serverValidation: aiAvailable };
}
