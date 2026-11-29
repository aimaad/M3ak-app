import { LIVE_ANGLES, liveProgress, retake } from '../angles';
import { AUTO_CAPTURE_MS, liveGuidance, nextValidSince } from '../guidance';
import { buildMetadata, targetSize } from '../prepare';
import { DEFAULT_THRESHOLDS, edgeDensity, laplacianVariance, measureFrame, meanLuminance, qualityIssues, type GrayImage } from '../quality';

const W = 160;
const H = 120;
const make = (fn: (x: number, y: number) => number): GrayImage => {
  const data = new Uint8Array(W * H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) data[y * W + x] = Math.max(0, Math.min(255, fn(x, y)));
  return { data, width: W, height: H, stride: W };
};
// Damier à cases de 3 px (très net), scène floue (variations douces), uni.
const sharp = make((x, y) => ((Math.floor(x / 3) + Math.floor(y / 3)) % 2 === 0 ? 60 : 160));
const blurred = make((x, y) => 110 + 4 * Math.sin(x / 9) * Math.cos(y / 9));
const flat = (v: number) => make(() => v);

describe('mesures', () => {
  it('luminance moyenne', () => {
    expect(meanLuminance(flat(30))).toBeCloseTo(30);
    expect(meanLuminance(flat(240))).toBeCloseTo(240);
  });
  it('netteté : nette > seuil, floue et uniforme < seuil', () => {
    expect(laplacianVariance(sharp)).toBeGreaterThan(DEFAULT_THRESHOLDS.minSharpness);
    expect(laplacianVariance(blurred)).toBeLessThan(DEFAULT_THRESHOLDS.minSharpness);
    expect(laplacianVariance(flat(120))).toBe(0);
  });
  it('densité de contours : riche pour une scène détaillée, nulle pour un mur uni', () => {
    expect(edgeDensity(sharp)).toBeGreaterThan(DEFAULT_THRESHOLDS.minEdgeDensity);
    expect(edgeDensity(flat(120))).toBe(0);
  });
  it('respecte le stride (lignes plus larges que l\'image)', () => {
    const data = new Uint8Array((W + 8) * H).fill(120);
    expect(meanLuminance({ data, width: W, height: H, stride: W + 8 })).toBeCloseTo(120);
  });
});

describe('problèmes de qualité', () => {
  it('image valide : aucune alerte', () => {
    expect(qualityIssues(measureFrame(sharp))).toEqual([]);
  });
  it('trop sombre / surexposé', () => {
    expect(qualityIssues({ sharpness: 500, brightness: 49, edgeDensity: 0.5 })).toEqual(['tooDark']);
    expect(qualityIssues({ sharpness: 500, brightness: 221, edgeDensity: 0.5 })).toEqual(['tooBright']);
    expect(qualityIssues({ sharpness: 500, brightness: 50, edgeDensity: 0.5 })).toEqual([]);
    expect(qualityIssues({ sharpness: 500, brightness: 220, edgeDensity: 0.5 })).toEqual([]);
  });
  it('flou : variance au seuil = refusée (strictement supérieure exigée)', () => {
    expect(qualityIssues({ sharpness: 100, brightness: 120, edgeDensity: 0.5 })).toEqual(['blurry']);
    expect(qualityIssues({ sharpness: 100.1, brightness: 120, edgeDensity: 0.5 })).toEqual([]);
  });
  it('pas de véhicule dans le cadre', () => {
    expect(qualityIssues(measureFrame(flat(120)))).toEqual(expect.arrayContaining(['blurry', 'noVehicle']));
  });
  it('seuils réglables', () => {
    expect(qualityIssues({ sharpness: 80, brightness: 120, edgeDensity: 0.5 }, { ...DEFAULT_THRESHOLDS, minSharpness: 50 })).toEqual([]);
  });
});

describe('guidage en direct', () => {
  const good = { sharpness: 500, brightness: 120, edgeDensity: 0.4 };
  it('aucune mesure : bouton verrouillé, rouge', () => {
    expect(liveGuidance(null, 0)).toEqual({ key: 'live.waiting', color: 'red', canCapture: false, autoCapture: false });
  });
  it('un problème : orange ; plusieurs : rouge ; bouton verrouillé', () => {
    expect(liveGuidance({ ...good, brightness: 20 }, 0)).toMatchObject({ key: 'live.tooDark', color: 'orange', canCapture: false });
    expect(liveGuidance({ sharpness: 10, brightness: 20, edgeDensity: 0 }, 0)).toMatchObject({ key: 'live.tooDark', color: 'red', canCapture: false });
    expect(liveGuidance({ ...good, sharpness: 10 }, 0)).toMatchObject({ key: 'live.blurry' });
    expect(liveGuidance({ ...good, edgeDensity: 0 }, 0)).toMatchObject({ key: 'live.noVehicle' });
  });
  it('valide mais pas encore stable : bouton débloqué, pas de prise automatique', () => {
    expect(liveGuidance(good, 400)).toEqual({ key: 'live.hold', color: 'orange', canCapture: true, autoCapture: false });
  });
  it('valide depuis 1 s : vert + prise automatique', () => {
    expect(liveGuidance(good, AUTO_CAPTURE_MS)).toEqual({ key: 'live.ready', color: 'green', canCapture: true, autoCapture: true });
  });
  it('suivi de stabilité', () => {
    expect(nextValidSince(null, true, 1000)).toBe(1000);
    expect(nextValidSince(1000, true, 1500)).toBe(1000);
    expect(nextValidSince(1000, false, 1600)).toBeNull();
  });
});

describe('parcours des 6 angles', () => {
  it('ordre exact et obligatoire', () => {
    expect([...LIVE_ANGLES]).toEqual(['avant', 'avant_droit', 'arriere_droit', 'arriere', 'arriere_gauche', 'avant_gauche']);
  });
  it('avancement et reprise d\'une photo', () => {
    expect(liveProgress([])).toMatchObject({ done: 0, current: 'avant', complete: false, fraction: 0 });
    const p = liveProgress(['avant', 'avant_droit']);
    expect(p).toMatchObject({ done: 2, current: 'arriere_droit' });
    expect(liveProgress(retake(['avant', 'avant_droit'], 'avant'))).toMatchObject({ done: 1, current: 'avant' });
    expect(liveProgress([...LIVE_ANGLES])).toMatchObject({ complete: true, current: null, fraction: 1 });
    expect(liveProgress(['capot', 'toit'])).toMatchObject({ done: 0 });
  });
});

describe('préparation pour l\'envoi', () => {
  it('réduit à 1080 px max sans agrandir', () => {
    expect(targetSize(4000, 3000)).toEqual({ width: 1080, height: 810 });
    expect(targetSize(3000, 4000)).toEqual({ width: 810, height: 1080 });
    expect(targetSize(800, 600)).toEqual({ width: 800, height: 600 });
  });
  it('métadonnées', () => {
    expect(buildMetadata('avant', { sharpness: 123.456, brightness: 99.94, edgeDensity: 0.3 }, new Date('2026-11-29T10:00:00Z')))
      .toEqual({ angle: 'avant', capturedAt: '2026-11-29T10:00:00.000Z', sharpness: 123.5, brightness: 99.9 });
  });
});
