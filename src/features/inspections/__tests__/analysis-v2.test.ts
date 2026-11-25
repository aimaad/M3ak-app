import {
  aggregateScores, CONFIDENCE_THRESHOLD, costUsd, isStableModelName, judgePhoto, platesMatch, sanitizeInspection, sanitizePhotoCheck, scorePair, type Expected,
} from '../../../../supabase/functions/_shared/inspection-v2';

describe('contrôle d\'une photo', () => {
  const good = { car_visible: true, face: 'avant_droit', sharp: true, sharpness: 0.9, lighting: 'ok', plate: '5002 | د | 25', dirty: false };

  it('accepte une photo nette, bien éclairée, avec la voiture visible', () => {
    expect(judgePhoto(sanitizePhotoCheck(good)!, 'face')).toEqual({ validation: 'valide', reasons: [], detectedFace: 'avant_droit', plate: '5002 | د | 25', dirty: false });
  });

  it('refuse floue, sombre, surexposée, sans voiture, ou une vue de l\'intérieur pour une face', () => {
    expect(judgePhoto({ ...good, sharp: false, sharpness: 0.2 }, 'face').reasons).toEqual(['blurry']);
    expect(judgePhoto({ ...good, lighting: 'sombre' }, 'face').reasons).toEqual(['too_dark']);
    expect(judgePhoto({ ...good, lighting: 'surexposee' }, 'face').reasons).toEqual(['overexposed']);
    expect(judgePhoto({ ...good, car_visible: false }, 'face').reasons).toContain('no_car');
    expect(judgePhoto({ ...good, face: 'interieur' }, 'face').reasons).toEqual(['wrong_view']);
    expect(judgePhoto({ ...good, face: 'interieur' }, 'interior').validation).toBe('valide');
  });

  it('la face reconnue par le serveur fait foi : une autre face que prévu n\'est pas un refus', () => {
    const verdict = judgePhoto({ ...good, face: 'droite' }, 'face');
    expect(verdict.validation).toBe('valide');
    expect(verdict.detectedFace).toBe('droite');
  });

  it('nettoie une réponse douteuse', () => {
    expect(sanitizePhotoCheck(null)).toBeNull();
    expect(sanitizePhotoCheck({ car_visible: 'oui' })).toBeNull();
    expect(sanitizePhotoCheck({ ...good, face: 'dessous', lighting: 'violet', sharpness: 7, plate: '  ' })).toMatchObject({ face: 'inconnue', lighting: 'ok', sharpness: 1, plate: null });
  });

  it('compare les plaques sans tenir compte des espaces, tirets et barres', () => {
    expect(platesMatch('5002 | د | 25', '5002-د-25')).toBe(true);
    expect(platesMatch('5002 د 25', '5003 د 25')).toBe(false);
    expect(platesMatch(null, '5002-د-25')).toBe(false);
    expect(platesMatch('', '')).toBe(false);
  });
});

describe('réponse de l\'analyse', () => {
  const refs = new Set(['P1', 'P2', 'P3']);
  const known = new Set(['k1']);
  const finding = (extra: object = {}) => ({ zone: 'portiere_arriere_droit', type: 'rayure', severity: 'grave', confidence: 0.94, photo_ref: '[P2]', bbox: { x: 0.2, y: 0.3, w: 0.4, h: 0.1 }, match: 'new', ...extra });

  it('garde une détection valide, avec son cadre et sa photo', () => {
    const result = sanitizeInspection({ plate_read: '5002-د-25', odometer: 49470, fuel_eighths: 4, warning_lights: [], quality: { conditions_difficiles: false, reason: null }, findings: [finding()] }, refs, known)!;
    expect(result.odometer).toBe(49470);
    expect(result.fuelEighths).toBe(4);
    expect(result.findings).toHaveLength(1);
    expect(result.findings[0]).toMatchObject({ isNew: true, to_verify: false, photoRef: 'P2', bbox: { x: 0.2, y: 0.3, w: 0.4, h: 0.1 } });
  });

  it('écarte ce qui est hors liste, sans photo connue, ou en double', () => {
    const result = sanitizeInspection({ findings: [finding({ zone: 'moteur' }), finding({ type: 'explosion' }), finding({ photo_ref: 'P9' }), finding(), finding({ confidence: 0.5 })], quality: {} }, refs, known)!;
    expect(result.findings).toHaveLength(1);
  });

  it('marque « à vérifier » sous le seuil de confiance et reconnaît les dommages connus', () => {
    const result = sanitizeInspection({ findings: [finding({ confidence: CONFIDENCE_THRESHOLD - 0.01 }), finding({ zone: 'capot', type: 'bosse', match: 'k1' }), finding({ zone: 'toit', match: 'inconnu' })], quality: {} }, refs, known)!;
    expect(result.findings.find((f) => f.zone === 'portiere_arriere_droit')!.to_verify).toBe(true);
    const old = result.findings.find((f) => f.zone === 'capot')!;
    expect(old).toMatchObject({ isNew: false, matchId: 'k1' });
    expect(result.findings.find((f) => f.zone === 'toit')!.isNew).toBe(true); // identifiant inconnu : traité comme nouveau, à confirmer par un humain
    expect(result.findings[result.findings.length - 1].isNew).toBe(false); // les nouveaux d'abord
  });

  it('borne les lectures et les cadres, refuse une réponse inexploitable', () => {
    const result = sanitizeInspection({ odometer: -5, fuel_eighths: 12, findings: [finding({ bbox: { x: 0.9, y: 0.9, w: 0.5, h: 0.5 } }), finding({ zone: 'toit', bbox: { x: 'a' } })], quality: {} }, refs, known)!;
    expect(result.odometer).toBeNull();
    expect(result.fuelEighths).toBeNull();
    expect(result.findings[0].bbox).toEqual({ x: 0.9, y: 0.9, w: expect.closeTo(0.1), h: expect.closeTo(0.1) });
    expect(result.findings[1].bbox).toBeNull();
    expect(sanitizeInspection('nimporte quoi', refs, known)).toBeNull();
    expect(sanitizeInspection({ findings: 'non' }, refs, known)).toBeNull();
  });
});

describe('notation et coût', () => {
  const expected: Expected = { retour: { odometer: 49470, fuel_eighths: 4 }, damages: [{ zone: 'portiere_arriere_droit', type: 'rayure', severity: 'grave', new: true }, { zone: 'capot', type: 'bosse', severity: 'leger', new: false }] };
  const result = (findings: object[], odometer = 49470, fuel = 4) => sanitizeInspection({ odometer, fuel_eighths: fuel, findings, quality: {} }, new Set(['P1']), new Set())!;
  const f = (zone: string, type: string, severity = 'grave') => ({ zone, type, severity, confidence: 0.9, photo_ref: 'P1', bbox: null, match: 'new' });

  it('rappel, précision et lectures sur une paire', () => {
    const score = scorePair(expected, result([f('portiere_arriere_droit', 'rayure'), f('toit', 'tache', 'leger')]));
    expect(score).toMatchObject({ expectedNew: 1, proposedNew: 2, foundNew: 1, falseAlarms: 1, severityOk: 1, odometerExact: true, fuelExact: true });
  });

  it('un dommage déjà connu au départ n\'est pas attendu, et une mauvaise lecture compte', () => {
    const score = scorePair(expected, result([], 49000, 3));
    expect(score).toMatchObject({ foundNew: 0, odometerExact: false, fuelExact: false });
  });

  it('cumule plusieurs paires', () => {
    const a = scorePair(expected, result([f('portiere_arriere_droit', 'rayure')]));
    const b = scorePair({ damages: [] }, result([f('toit', 'tache')], 1, 1));
    const totals = aggregateScores([a, b]);
    expect(totals.recall).toBe(1);
    expect(totals.precision).toBe(0.5);
    expect(totals.odometerExact).toBe(1);
    expect(totals.pairs).toBe(2);
    expect(aggregateScores([scorePair({ damages: [] }, result([]))]).recall).toBeNull();
  });

  it('coût d\'un appel selon le tarif connu, null pour un modèle inconnu', () => {
    expect(costUsd('gemini-2.5-flash', { inputTokens: 1_000_000, outputTokens: 100_000 })).toBeCloseTo(0.3 + 0.25);
    expect(costUsd('modele-inconnu', { inputTokens: 1, outputTokens: 1 })).toBeNull();
  });

  it('reconnaît un modèle stable : ni alias « latest », ni préversion', () => {
    expect(isStableModelName('models/gemini-2.5-flash')).toBe(true);
    expect(isStableModelName('gemini-2.5-pro')).toBe(true);
    expect(isStableModelName('gemini-2.5-flash-lite')).toBe(true);
    expect(isStableModelName('gemini-flash-latest')).toBe(false);
    expect(isStableModelName('gemini-2.5-flash-preview-05-20')).toBe(false);
    expect(isStableModelName('gemini-2.0-flash-exp')).toBe(false);
    expect(isStableModelName('gemini-2.5-flash-image')).toBe(false);
  });
});
