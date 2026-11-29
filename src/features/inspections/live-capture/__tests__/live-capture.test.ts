import { LIVE_ANGLES, liveProgress, retake } from '../angles';
import { AUTO_CAPTURE_MS, liveGuidance, SIMPLE_GUIDANCE, nextValidSince } from '../guidance';
import { AUTO_TORCH_MS, FORCE_BUTTON_MS, nextLowLightSince, nextNotGreenSince, shouldAutoTorch, showForceButton } from '../safety';
import { deriveView, initialSession, sessionReducer, torchIsOn, type SessionState } from '../session';
import { buildMetadata, targetSize } from '../prepare';
import { DEFAULT_THRESHOLDS, edgeDensity, laplacianVariance, measureFrame, meanLuminance, qualityIssues, type GrayImage } from '../quality';
import { nextOverlayLevel, OVERLAY_LEVELS, pickReferencePhotos, type ReferencePhoto } from '../reference';
import { computeCoverage, missingAngles, progressAngles } from '../coverage';
import { plateBanner } from '../plate';
import type { PendingEvidence } from '../../evidence-queue';
import type { PhotoV2 } from '../../photo-progress';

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
  it('sans analyse en direct : bouton libre, jamais de prise automatique', () => {
    expect(SIMPLE_GUIDANCE).toMatchObject({ canCapture: true, autoCapture: false, color: 'white' });
  });
  it('suivi de stabilité', () => {
    expect(nextValidSince(null, true, 1000)).toBe(1000);
    expect(nextValidSince(1000, true, 1500)).toBe(1000);
    expect(nextValidSince(1000, false, 1600)).toBeNull();
  });
});

describe('parcours des 6 angles', () => {
  it('ordre exact et obligatoire', () => {
    const six = ['avant', 'avant_droit', 'arriere_droit', 'arriere', 'arriere_gauche', 'avant_gauche'];
    expect(LIVE_ANGLES.filter((a) => six.includes(a))).toEqual(six);
    expect(LIVE_ANGLES).toHaveLength(8);
    expect(LIVE_ANGLES.filter((a) => !six.includes(a))).toEqual(['lateral_droit', 'lateral_gauche']);
  });
  it('avancement et reprise d\'une photo', () => {
    expect(liveProgress([])).toMatchObject({ done: 0, current: 'avant', complete: false, fraction: 0 });
    const p = liveProgress(['avant', 'avant_droit']);
    expect(p).toMatchObject({ done: 2, current: 'lateral_droit' });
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
      .toEqual({ angle: 'avant', capturedAt: '2026-11-29T10:00:00.000Z', sharpness: 123.5, brightness: 99.9, forcedCapture: false, liveChecked: true });
    expect(buildMetadata('avant', { sharpness: 0, brightness: 0, edgeDensity: 0 }, new Date(0), false, false).liveChecked).toBe(false);
    expect(buildMetadata('detail_zoom', { sharpness: 1, brightness: 1, edgeDensity: 0 }, new Date(0), true)).toMatchObject({ angle: 'detail_zoom', forcedCapture: true });
  });
});

describe('sécurités anti-blocage', () => {
  it('flash automatique après 2 s sous le seuil, pas avant, pas sans torche', () => {
    let since = nextLowLightSince(null, 30, 1000);
    expect(since).toBe(1000);
    since = nextLowLightSince(since, 20, 2500);
    expect(since).toBe(1000);
    expect(shouldAutoTorch(since, 1000 + AUTO_TORCH_MS - 1, true)).toBe(false);
    expect(shouldAutoTorch(since, 1000 + AUTO_TORCH_MS, true)).toBe(true);
    expect(shouldAutoTorch(since, 5000, false)).toBe(false);
    expect(nextLowLightSince(since, 80, 3000)).toBeNull();
    expect(nextLowLightSince(since, 50, 3000)).toBeNull();
    expect(nextLowLightSince(since, null, 3000)).toBeNull();
  });
  it('bouton « Forcer la capture » seulement après 5 s sans vert', () => {
    let since = nextNotGreenSince(null, false, 0);
    expect(showForceButton(since, FORCE_BUTTON_MS - 1)).toBe(false);
    expect(showForceButton(since, FORCE_BUTTON_MS)).toBe(true);
    since = nextNotGreenSince(since, true, 6000);
    expect(since).toBeNull();
    expect(showForceButton(since, 99999)).toBe(false);
    expect(nextNotGreenSince(nextNotGreenSince(null, false, 10), false, 20)).toBe(10);
  });
});

describe('état de la prise de vue', () => {
  const run = (actions: Parameters<typeof sessionReducer>[1][], from: SessionState = initialSession) => actions.reduce(sessionReducer, from);
  const good = { sharpness: 500, brightness: 120, edgeDensity: 0.4 };
  const dark = { sharpness: 500, brightness: 20, edgeDensity: 0.4 };
  const m = (metrics: typeof good, at: number, hasTorch = true) => ({ type: 'metrics' as const, metrics, at, thresholds: DEFAULT_THRESHOLDS, hasTorch });

  it('vert seulement après 1 s de stabilité, rouge/orange avant', () => {
    let s = run([{ type: 'newShot', at: 0 }, m(good, 100)]);
    expect(deriveView(s, true).guidance).toMatchObject({ key: 'live.hold', canCapture: true, autoCapture: false });
    s = run([m(good, 1100)], s);
    expect(deriveView(s, true).guidance).toMatchObject({ key: 'live.ready', color: 'green', autoCapture: true });
    s = run([m({ ...good, sharpness: 5 }, 1200)], s);
    expect(deriveView(s, true).guidance).toMatchObject({ key: 'live.blurry', canCapture: false });
    s = run([m(good, 1300)], s);
    expect(deriveView(s, true).guidance.autoCapture).toBe(false);
  });
  it('caméra figée : mesure périmée = bouton verrouillé', () => {
    const s = run([{ type: 'newShot', at: 0 }, m(good, 100), { type: 'tick', at: 2000 }]);
    expect(deriveView(s, true).guidance).toMatchObject({ key: 'live.waiting', canCapture: false });
  });
  it('« Forcer la capture » apparaît après 5 s, même sans aucune mesure', () => {
    const s = run([{ type: 'newShot', at: 0 }, { type: 'tick', at: 4900 }]);
    expect(deriveView(s, true).showForce).toBe(false);
    expect(deriveView(run([{ type: 'tick', at: 5000 }], s), true).showForce).toBe(true);
    const ok = run([m(good, 5100)], s);
    expect(deriveView(ok, true).showForce).toBe(false);
  });
  it('flash automatique après 2 s dans le noir, qui reste allumé quand la lumière remonte', () => {
    let s = run([{ type: 'newShot', at: 0 }, m(dark, 100), m(dark, 2000)]);
    expect(deriveView(s, true).torchOn).toBe(false);
    s = run([m(dark, 2100)], s);
    expect(deriveView(s, true)).toMatchObject({ torchOn: true, torchJustAuto: true });
    s = run([m(good, 2300)], s);
    expect(deriveView(s, true).torchOn).toBe(true);
    expect(deriveView(s, false).torchOn).toBe(false);
  });
  it('éteindre le flash à la main empêche de le rallumer automatiquement', () => {
    let s = run([m(dark, 0), m(dark, 2500), { type: 'tapTorch', hasTorch: true }]);
    expect(torchIsOn(s, true)).toBe(false);
    s = run([m(dark, 6000)], s);
    expect(torchIsOn(s, true)).toBe(false);
    s = run([{ type: 'tapTorch', hasTorch: true }], s);
    expect(torchIsOn(s, true)).toBe(true);
  });
});

describe('côtés pris (tour libre : c\'est la face reconnue qui compte)', () => {
  const photo = (angle: string, seq: number, validation: PhotoV2['validation'], rejectReason: string | null = null, kind = 'face', detectedFace: string | null = null): PhotoV2 => ({ id: `${angle}${seq}`, angle, kind, seq, validation, detectedFace, rejectReason });
  const queued = (angle: string, seq: number, inspectionId = 'i1', kind: PendingEvidence['kind'] = 'face') => ({ inspectionId, angle, seq, kind }) as PendingEvidence;
  it('valide = prise ; refusée = à reprendre avec la raison', () => {
    const c = computeCoverage([photo('avant', 1, 'valide', null, 'face', 'avant'), photo('avant_droit', 1, 'refusee', 'blurry'), photo('arriere', 1, 'non_verifiee')], [], 'i1');
    expect(c.covered).toEqual(['avant', 'arriere']);
    expect(c.refused).toEqual({ avant_droit: 'blurry' });
  });
  it('la face RECONNUE prime sur le côté visé : photographier l\'arrière alors que l\'app visait l\'avant couvre l\'arrière', () => {
    const c = computeCoverage([photo('avant', 1, 'valide', null, 'face', 'arriere')], [], 'i1');
    expect(c.covered).toEqual(['arriere']);
  });
  it('profils : la face « droite » du serveur correspond à l\'angle lateral_droit', () => {
    expect(computeCoverage([photo('avant', 1, 'valide', null, 'face', 'droite'), photo('avant', 2, 'valide', null, 'face', 'gauche')], [], 'i1').covered).toEqual(['lateral_droit', 'lateral_gauche']);
  });
  it('plusieurs photos du même côté : un seul côté couvert', () => {
    expect(computeCoverage([photo('avant', 1, 'valide', null, 'face', 'avant'), photo('avant', 2, 'valide', null, 'face', 'avant')], [], 'i1').covered).toEqual(['avant']);
  });
  it('photo en attente : côté provisoire (pas confirmé), compté pour l\'avancement ; autre inspection ignorée', () => {
    const c = computeCoverage([], [queued('avant', 1), queued('arriere', 1, 'autre')], 'i1');
    expect(c.covered).toEqual([]);
    expect(c.provisional).toEqual(['avant']);
    expect(progressAngles(c)).toEqual(['avant']);
    expect(missingAngles(c)).toHaveLength(7);
  });
  it('un côté déjà confirmé n\'est plus provisoire', () => {
    const c = computeCoverage([photo('avant', 1, 'valide', null, 'face', 'avant')], [queued('avant', 2)], 'i1');
    expect(c.covered).toEqual(['avant']);
    expect(c.provisional).toEqual([]);
  });
  it('dernière photo refusée : raison à afficher ; rien si une photo attend encore ou si la dernière est bonne', () => {
    expect(computeCoverage([photo('avant', 1, 'valide', null, 'face', 'avant'), photo('avant_droit', 1, 'refusee', 'too_dark')], [], 'i1').latestRefusal).toBe('too_dark');
    expect(computeCoverage([photo('avant', 1, 'refusee', 'too_dark')], [queued('avant', 2)], 'i1').latestRefusal).toBeNull();
    expect(computeCoverage([photo('avant', 1, 'refusee', 'too_dark'), photo('avant', 2, 'valide', null, 'face', 'avant')], [], 'i1').latestRefusal).toBeNull();
  });
  it('dernier côté RECONNU par le serveur (pour que l\'employé voie ce que l\'IA a compris)', () => {
    const c = computeCoverage([photo('avant', 1, 'valide', null, 'face', 'avant'), photo('avant_droit', 1, 'valide', null, 'face', 'arriere_gauche')], [], 'i1');
    expect(c.latestRecognized).toBe('arriere_gauche');
    expect(computeCoverage([], [], 'i1').latestRecognized).toBeNull();
  });
  it('photos dont le côté n\'a pas été reconnu (IA indisponible) : signalées, sauf si elles attendent encore leur envoi', () => {
    expect(computeCoverage([photo('lateral_droit', 1, 'non_verifiee')], [], 'i1').unrecognized).toBe(1);
    expect(computeCoverage([photo('lateral_droit', 1, 'valide')], [], 'i1').unrecognized).toBe(1);
    expect(computeCoverage([photo('lateral_droit', 1, 'valide', null, 'face', 'arriere')], [], 'i1').unrecognized).toBe(0);
    expect(computeCoverage([photo('lateral_droit', 1, 'refusee', 'blurry')], [], 'i1').unrecognized).toBe(0);
    expect(computeCoverage([photo('lateral_droit', 1, 'non_verifiee')], [queued('avant', 2)], 'i1').unrecognized).toBe(0);
    expect(computeCoverage([photo('lateral_droit', 1, 'non_verifiee')], [], 'i1').unrecognizedPhotoId).toBe('lateral_droit1');
  });
  it('gros plans : comptés (serveur + attente), refusés exclus, 3 maximum', () => {
    const z = computeCoverage([photo('detail_zoom', 1, 'valide', null, 'closeup'), photo('detail_zoom', 2, 'refusee', 'blurry', 'closeup')], [queued('detail_zoom', 3, 'i1', 'closeup')], 'i1');
    expect(z.zoomCount).toBe(2);
    expect(computeCoverage([], [1, 2, 3, 4, 5].map((n) => queued('detail_zoom', n, 'i1', 'closeup')), 'i1').zoomCount).toBe(3);
  });
});

describe('calque de la photo de départ', () => {
  const ref = (angle: string, seq: number, validation: ReferencePhoto['validation'], kind = 'face'): ReferencePhoto => ({ angle, kind, seq, validation, url: `${angle}-${seq}.jpg`, storageBucket: 'inspection-evidence' });
  it('une photo par angle : validée d\'abord, puis la plus récente ; refusées, gros plans et angles hors parcours ignorés', () => {
    const picked = pickReferencePhotos([ref('avant', 1, 'valide'), ref('avant', 2, 'non_verifiee'), ref('avant_droit', 1, 'refusee'), ref('arriere', 1, 'non_verifiee'), ref('arriere', 3, 'non_verifiee'), ref('detail_zoom', 1, 'valide', 'closeup'), ref('tableau_de_bord', 1, 'valide', 'interior')]);
    expect(picked.avant?.seq).toBe(1);
    expect(picked.avant_droit).toBeUndefined();
    expect(picked.arriere?.seq).toBe(3);
    expect(Object.keys(picked).sort()).toEqual(['arriere', 'avant']);
  });
  it('bouton rapide : parcourt les transparences puis masque, puis recommence', () => {
    let level: number = OVERLAY_LEVELS[0];
    const seen = [level];
    for (let i = 0; i < OVERLAY_LEVELS.length; i++) { level = nextOverlayLevel(level); seen.push(level); }
    expect(seen).toEqual([0.4, 0.65, 0.2, 0, 0.4]);
    expect(nextOverlayLevel(0.123)).toBe(0.4);
  });
});

describe('qualité avec détecteur de voiture', () => {
  const ok = { sharpness: 500, brightness: 120, edgeDensity: 0 };
  it('avec détecteur, la détection remplace la densité de contours', () => {
    expect(qualityIssues({ ...ok, carBox: { x: 0.1, y: 0.4, w: 0.8, h: 0.2 } })).toEqual([]);
    expect(qualityIssues({ ...ok, carBox: null })).toEqual(['noVehicle']);
    expect(qualityIssues({ ...ok, carBox: { x: 0, y: 0.4, w: 0.95, h: 0.2 } })).toEqual(['moveBack']);
    expect(qualityIssues({ ...ok, carBox: { x: 0.3, y: 0.4, w: 0.4, h: 0.2 } })).toEqual(['moveCloser']);
  });
  it('sans détecteur (carBox absent) : on se rabat sur la densité de contours', () => {
    expect(qualityIssues(ok)).toEqual(['noVehicle']);
    expect(qualityIssues({ ...ok, edgeDensity: 0.4 })).toEqual([]);
  });
  it('gros plan : aucune voiture exigée', () => {
    expect(qualityIssues({ ...ok, carBox: null }, { ...DEFAULT_THRESHOLDS, requireVehicle: false })).toEqual([]);
  });
  it('messages de cadrage en direct', () => {
    expect(liveGuidance({ ...ok, carBox: { x: 0, y: 0.4, w: 0.95, h: 0.2 } }, 0)).toMatchObject({ key: 'live.moveBack', canCapture: false });
    expect(liveGuidance({ ...ok, carBox: { x: 0.3, y: 0.4, w: 0.4, h: 0.2 } }, 0)).toMatchObject({ key: 'live.moveCloser' });
    expect(liveGuidance({ ...ok, carBox: { x: 0.34, y: 0.35, w: 0.64, h: 0.3 } }, 0)).toMatchObject({ key: 'live.center' });
  });
});

describe('est-ce la bonne voiture ?', () => {
  const p = (angle: string, seq: number, plateCheck: 'match' | 'close' | 'mismatch' | null, plateRead: string | null = null, kind = 'face'): PhotoV2 => ({ id: `${angle}${seq}`, angle, kind, seq, validation: 'valide', detectedFace: angle, rejectReason: null, plateCheck, plateRead });
  it('aucune plaque lue : rien à dire', () => {
    expect(computeCoverage([p('avant', 1, null)], [], 'i1').plate).toBeNull();
    expect(plateBanner(null, false)).toBe('none');
  });
  it('la DERNIÈRE plaque lue fait foi (une voiture voisine dans le décor ne reste pas l\'alerte finale)', () => {
    const c = computeCoverage([p('avant', 1, 'mismatch', '1234 | د | 6'), p('arriere', 1, null), p('arriere_droit', 1, 'match', '8921 | ب | 14')], [], 'i1');
    expect(c.plate).toEqual({ status: 'match', read: '8921 | ب | 14' });
    expect(computeCoverage([p('avant', 1, 'match', 'x'), p('arriere', 1, 'mismatch', '1234 | د | 6')], [], 'i1').plate).toEqual({ status: 'mismatch', read: '1234 | د | 6' });
  });
  it('les plaques lues sur un gros plan ou une roue ne comptent pas', () => {
    expect(computeCoverage([p('detail_zoom', 1, 'mismatch', 'zz', 'closeup')], [], 'i1').plate).toBeNull();
  });
  it('bandeau : vérifiée, à vérifier, alerte, ou confirmée par l\'employé', () => {
    expect(plateBanner({ status: 'match', read: 'a' }, false)).toBe('verified');
    expect(plateBanner({ status: 'close', read: 'a' }, false)).toBe('close');
    expect(plateBanner({ status: 'mismatch', read: 'a' }, false)).toBe('mismatch');
    expect(plateBanner({ status: 'mismatch', read: 'a' }, true)).toBe('confirmed');
    expect(plateBanner({ status: 'match', read: 'a' }, true)).toBe('verified');
  });
});
