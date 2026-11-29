// Détection de la voiture dans l'image de la caméra (modèle SSD MobileNet entraîné sur COCO, 4 Mo, licence Apache 2.0, voir assets/models).
// Logique PURE : transformation de l'image en entrée du modèle, lecture de sa sortie, cadrage. Les fonctions portent 'worklet' pour tourner sur le fil de la caméra.
import type { GrayImage } from './quality';

/** Rectangle en proportions de l'image (0-1), origine en haut à gauche. */
export type Box = { x: number; y: number; w: number; h: number };

export const MODEL_INPUT_SIZE = 300;
/** Classes COCO de ce modèle (indices de sortie) : voiture, bus, camion (utilitaires). */
export const VEHICLE_CLASSES: readonly number[] = [2, 5, 7];
export const MIN_VEHICLE_SCORE = 0.5;

/** Disposition des octets d'un pixel selon le format de la caméra. */
export type PixelLayout = { bytesPerPixel: 3 | 4; r: number; g: number; b: number };
export function pixelLayout(format: string): PixelLayout | null {
  'worklet';
  if (format === 'rgb-bgra-8-bit') return { bytesPerPixel: 4, r: 2, g: 1, b: 0 };
  if (format === 'rgb-rgba-8-bit') return { bytesPerPixel: 4, r: 0, g: 1, b: 2 };
  if (format === 'rgb-rgb-8-bit') return { bytesPerPixel: 3, r: 0, g: 1, b: 2 };
  return null;
}

export type RgbImage = { data: Uint8Array; width: number; height: number; stride: number; layout: PixelLayout };

/** Image réduite à la taille du modèle (octets RVB, plus proche voisin) : toute l'image est conservée, sans recadrage. */
export function toModelInput(img: RgbImage, size = MODEL_INPUT_SIZE): Uint8Array {
  'worklet';
  const out = new Uint8Array(size * size * 3);
  const { layout } = img;
  for (let y = 0; y < size; y++) {
    const sy = Math.min(img.height - 1, Math.floor(((y + 0.5) * img.height) / size));
    const row = sy * img.stride;
    for (let x = 0; x < size; x++) {
      const sx = Math.min(img.width - 1, Math.floor(((x + 0.5) * img.width) / size));
      const i = row + sx * layout.bytesPerPixel;
      const o = (y * size + x) * 3;
      out[o] = img.data[i + layout.r];
      out[o + 1] = img.data[i + layout.g];
      out[o + 2] = img.data[i + layout.b];
    }
  }
  return out;
}

/** Niveaux de gris (luminance) de l'image, réduite d'un facteur `step` : sert aux mesures de netteté et de luminosité. */
export function toGray(img: RgbImage, step = 2): GrayImage {
  'worklet';
  const width = Math.floor(img.width / step);
  const height = Math.floor(img.height / step);
  const data = new Uint8Array(width * height);
  const { layout } = img;
  for (let y = 0; y < height; y++) {
    const row = y * step * img.stride;
    for (let x = 0; x < width; x++) {
      const i = row + x * step * layout.bytesPerPixel;
      data[y * width + x] = (img.data[i + layout.r] * 77 + img.data[i + layout.g] * 150 + img.data[i + layout.b] * 29) >> 8;
    }
  }
  return { data, width, height, stride: width };
}

/**
 * Lecture de la sortie du modèle : `boxes` = 4 valeurs par détection (haut, gauche, bas, droite, en proportions), `classes`, `scores`, `count`.
 * Retourne le plus grand véhicule sûr à au moins `minScore`, ou null.
 */
export function pickVehicle(boxes: ArrayLike<number>, classes: ArrayLike<number>, scores: ArrayLike<number>, count: number, minScore = MIN_VEHICLE_SCORE): Box | null {
  'worklet';
  let best: Box | null = null;
  let bestArea = 0;
  const n = Math.min(Math.floor(count), classes.length, scores.length, Math.floor(boxes.length / 4));
  for (let i = 0; i < n; i++) {
    if (scores[i] < minScore || !VEHICLE_CLASSES.includes(Math.round(classes[i]))) continue;
    const top = Math.min(1, Math.max(0, boxes[i * 4]));
    const left = Math.min(1, Math.max(0, boxes[i * 4 + 1]));
    const bottom = Math.min(1, Math.max(0, boxes[i * 4 + 2]));
    const right = Math.min(1, Math.max(0, boxes[i * 4 + 3]));
    const w = right - left;
    const h = bottom - top;
    if (w <= 0 || h <= 0 || w * h <= bestArea) continue;
    bestArea = w * h;
    best = { x: left, y: top, w, h };
  }
  return best;
}

/** Position du rectangle à l'écran quand l'aperçu remplit l'écran en rognant les bords (« cover ») : l'image est agrandie puis centrée. */
export function boxToView(box: Box, frameWidth: number, frameHeight: number, viewWidth: number, viewHeight: number): { left: number; top: number; width: number; height: number } {
  const scale = Math.max(viewWidth / frameWidth, viewHeight / frameHeight);
  const offsetX = (viewWidth - frameWidth * scale) / 2;
  const offsetY = (viewHeight - frameHeight * scale) / 2;
  return { left: offsetX + box.x * frameWidth * scale, top: offsetY + box.y * frameHeight * scale, width: box.w * frameWidth * scale, height: box.h * frameHeight * scale };
}
