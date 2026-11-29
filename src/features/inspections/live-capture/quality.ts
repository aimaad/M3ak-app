// Contrôle qualité d'une image de la caméra : netteté, luminosité, présence du véhicule dans le cadre.
// Logique PURE (tableaux d'octets en entrée), donc testable. Les fonctions portent la directive 'worklet' pour tourner
// sur le fil de la caméra (Vision Camera) sans passer par le fil principal de l'app.

import type { Box } from './detection';
import { framingIssue } from './framing';

/** Seuils réglables (valeurs de départ, à affiner sur de vraies photos). */
export type QualityThresholds = {
  /** Variance du Laplacien minimale (en dessous = flou). */
  minSharpness: number;
  /** Luminance moyenne minimale (0-255) : en dessous = trop sombre. */
  minBrightness: number;
  /** Luminance moyenne maximale (0-255) : au-dessus = surexposé. */
  maxBrightness: number;
  /** Part minimale de pixels « de contour » dans la zone du masque : en dessous = pas de véhicule dans le cadre. */
  minEdgeDensity: number;
  /** Seuil de gradient (0-255) pour compter un pixel comme contour. */
  edgeGradient: number;
  /** Exiger une voiture dans le cadre (faux pour les gros plans). */
  requireVehicle: boolean;
};

export const DEFAULT_THRESHOLDS: QualityThresholds = {
  minSharpness: 100,
  minBrightness: 50,
  maxBrightness: 220,
  minEdgeDensity: 0.08,
  edgeGradient: 40,
  requireVehicle: true,
};

/** Image en niveaux de gris (plan Y du format YUV) : `stride` = octets par ligne (≥ width). */
export type GrayImage = { data: Uint8Array | Uint8ClampedArray | number[]; width: number; height: number; stride: number };
/** Zone du masque, en fractions de l'image (0-1). */
export type Roi = { x: number; y: number; w: number; h: number };
export const CENTER_ROI: Roi = { x: 0.15, y: 0.25, w: 0.7, h: 0.5 };

/** Luminance moyenne (0-255), en lisant un pixel sur `step` pour rester rapide. */
export function meanLuminance(img: GrayImage, step = 4): number {
  'worklet';
  let sum = 0;
  let n = 0;
  for (let y = 0; y < img.height; y += step) {
    const row = y * img.stride;
    for (let x = 0; x < img.width; x += step) { sum += img.data[row + x]; n++; }
  }
  return n === 0 ? 0 : sum / n;
}

/** Variance du Laplacien (noyau 3x3 : 4-voisins moins 4 fois le centre) : grande = image nette, petite = floue. */
export function laplacianVariance(img: GrayImage, step = 2): number {
  'worklet';
  let sum = 0;
  let sumSq = 0;
  let n = 0;
  for (let y = step; y < img.height - step; y += step) {
    const row = y * img.stride;
    for (let x = step; x < img.width - step; x += step) {
      const i = row + x;
      const v = img.data[i - step] + img.data[i + step] + img.data[i - step * img.stride] + img.data[i + step * img.stride] - 4 * img.data[i];
      sum += v; sumSq += v * v; n++;
    }
  }
  if (n === 0) return 0;
  const mean = sum / n;
  return sumSq / n - mean * mean;
}

/** Part de pixels « de contour » (gradient fort) dans la zone du masque : un véhicule est riche en contours, un mur uni ou le ciel non. */
export function edgeDensity(img: GrayImage, roi: Roi = CENTER_ROI, gradient = DEFAULT_THRESHOLDS.edgeGradient, step = 2): number {
  'worklet';
  const x0 = Math.max(step, Math.floor(roi.x * img.width));
  const x1 = Math.min(img.width - step, Math.ceil((roi.x + roi.w) * img.width));
  const y0 = Math.max(step, Math.floor(roi.y * img.height));
  const y1 = Math.min(img.height - step, Math.ceil((roi.y + roi.h) * img.height));
  let edges = 0;
  let n = 0;
  for (let y = y0; y < y1; y += step) {
    const row = y * img.stride;
    for (let x = x0; x < x1; x += step) {
      const i = row + x;
      const gx = img.data[i + step] - img.data[i - step];
      const gy = img.data[i + step * img.stride] - img.data[i - step * img.stride];
      if (Math.abs(gx) + Math.abs(gy) >= gradient) edges++;
      n++;
    }
  }
  return n === 0 ? 0 : edges / n;
}

/** `carBox` : voiture détectée par le modèle (null = aucune) ; absent (undefined) = pas de détecteur, on se rabat sur la densité de contours. */
export type QualityMetrics = { sharpness: number; brightness: number; edgeDensity: number; carBox?: Box | null };

export function measureFrame(img: GrayImage, roi: Roi = CENTER_ROI, thresholds: QualityThresholds = DEFAULT_THRESHOLDS): QualityMetrics {
  'worklet';
  return { sharpness: laplacianVariance(img), brightness: meanLuminance(img), edgeDensity: edgeDensity(img, roi, thresholds.edgeGradient) };
}

export type QualityIssue = 'tooDark' | 'tooBright' | 'blurry' | 'noVehicle' | 'moveBack' | 'moveCloser' | 'center';

/** Problèmes à corriger, par ordre d'importance (luminosité, puis flou, puis cadrage). Liste vide = image valide. */
export function qualityIssues(m: QualityMetrics, t: QualityThresholds = DEFAULT_THRESHOLDS): QualityIssue[] {
  'worklet';
  const issues: QualityIssue[] = [];
  if (m.brightness < t.minBrightness) issues.push('tooDark');
  else if (m.brightness > t.maxBrightness) issues.push('tooBright');
  if (m.sharpness <= t.minSharpness) issues.push('blurry');
  if (t.requireVehicle) {
    if (m.carBox !== undefined) {
      const framing = framingIssue(m.carBox);
      if (framing) issues.push(framing);
    } else if (m.edgeDensity < t.minEdgeDensity) issues.push('noVehicle');
  }
  return issues;
}
