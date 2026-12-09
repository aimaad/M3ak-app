import {
  aggregateScores, CLEANLINESS_PROMPT, sanitizeCleanliness, inspectPrompt, CONFIDENCE_THRESHOLD, costUsd, effectiveFace, photoLabel, zoneCompatible, ZONES, TYPES, isStableModelName, judgePhoto, faceFromView, plateCheck, plateDigits, VALIDATE_PROMPT, platesMatch, sanitizeInspection, sanitizePhotoCheck, scorePair, type Expected,
} from '../../../../supabase/functions/_shared/inspection-v2';

describe('contrôle d\'une photo', () => {
  const good = { car_visible: true, face: 'avant_droit', sharp: true, sharpness: 0.9, lighting: 'ok', plate: '5002 | د | 25', dirty: false };

  it('accepte une photo nette, bien éclairée, avec la voiture visible', () => {
    expect(judgePhoto(sanitizePhotoCheck(good)!, 'face')).toEqual({ validation: 'valide', reasons: [], detectedFace: 'avant_droit', detectedInterior: null, plate: '5002 | د | 25', dirty: false });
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

describe('face reconnue par le serveur', () => {
  it('la face reconnue prime sur l\'angle visé ; sans face reconnue, on garde l\'angle visé', () => {
    expect(effectiveFace({ angle: 'avant', kind: 'face', detectedFace: 'avant_droit' })).toBe('avant_droit');
    expect(effectiveFace({ angle: 'lateral_droit', kind: 'face', detectedFace: null })).toBe('droite');
    expect(effectiveFace({ angle: 'lateral_gauche', kind: 'face', detectedFace: 'gauche' })).toBe('gauche');
  });

  it('les roues, l\'intérieur et les gros plans n\'ont pas de face', () => {
    expect(effectiveFace({ angle: 'jante_avant_droit', kind: 'face', detectedFace: 'avant' })).toBeNull();
    expect(effectiveFace({ angle: 'tableau_de_bord', kind: 'interior', detectedFace: null })).toBeNull();
    expect(effectiveFace({ angle: 'autre', kind: 'closeup', detectedFace: 'avant' })).toBeNull();
  });

  it('l\'étiquette envoyée à l\'IA porte la face reconnue, jamais l\'angle visé s\'il diffère', () => {
    expect(photoLabel({ angle: 'avant', kind: 'face', detectedFace: 'gauche' })).toBe('face gauche');
    expect(photoLabel({ angle: 'avant', kind: 'face', detectedFace: null })).toBe('face avant');
    expect(photoLabel({ angle: 'jante_arriere_gauche', kind: 'face', detectedFace: null })).toBe('roue arriere_gauche');
    expect(photoLabel({ angle: 'autre', kind: 'closeup', detectedFace: null })).toBe('gros plan');
  });
});

describe('une zone n\'est jamais posée sur la mauvaise face', () => {
  const raw = (zone: string, ref = 'P1') => ({ plate_read: null, odometer: null, fuel_eighths: null, warning_lights: [], quality: { conditions_difficiles: false, reason: null }, findings: [{ zone, type: 'rayure', severity: 'leger', confidence: 0.95, photo_ref: ref, bbox: null, match: 'new' }] });

  it('compatibilité zone / face', () => {
    expect(zoneCompatible('portiere_avant_gauche', 'gauche')).toBe(true);
    expect(zoneCompatible('portiere_avant_gauche', 'droite')).toBe(false);
    expect(zoneCompatible('pare_choc_arriere', 'avant')).toBe(false);
    expect(zoneCompatible('toit', 'avant')).toBe(true);
    expect(zoneCompatible('portiere_avant_gauche', null)).toBe(true);
  });

  it('une détection sur une zone invisible depuis la face de la photo part « à vérifier », même très confiante', () => {
    const faces = new Map<string, 'droite' | 'gauche' | null>([['P1', 'droite']]);
    const bad = sanitizeInspection(raw('portiere_avant_gauche'), new Set(['P1']), new Set(), faces)!;
    expect(bad.findings[0]).toMatchObject({ zone: 'portiere_avant_gauche', zoneMismatch: true, to_verify: true });
    const good = sanitizeInspection(raw('portiere_avant_droit'), new Set(['P1']), new Set(), faces)!;
    expect(good.findings[0]).toMatchObject({ zoneMismatch: false, to_verify: false });
  });

  it('avec la face reconnue (et non l\'angle visé), la même détection est jugée au bon endroit', () => {
    // photo visée « avant » mais reconnue « gauche » : une portière gauche est cohérente
    const face = effectiveFace({ angle: 'avant', kind: 'face', detectedFace: 'gauche' });
    const result = sanitizeInspection(raw('portiere_avant_gauche'), new Set(['P1']), new Set(), new Map([['P1', face]]))!;
    expect(result.findings[0].zoneMismatch).toBe(false);
  });
});

declare const __dirname: string;
declare function require(name: string): any;
const nodeRequire = require;

describe('vocabulaire des dommages manuels', () => {
  it('les zones et types proposés à la main existent dans le vocabulaire partagé', () => {
    const { MAP_ROWS, OTHER_ZONES, DAMAGE_TYPES } = require('../manual-damage-zones');
    for (const zone of [...MAP_ROWS.flat(), ...OTHER_ZONES]) expect(ZONES).toContain(zone);
    for (const type of DAMAGE_TYPES) expect(TYPES).toContain(type);
  });

  it('la liste de zones et de types de la fonction SQL add_manual_finding est identique au vocabulaire partagé', () => {
    const fs = nodeRequire('node:fs');
    const path = nodeRequire('node:path');
    const sql = fs.readFileSync(path.resolve(__dirname, '../../../../supabase/migrations/0092_closeups_and_manual_damages.sql'), 'utf8');
    const list = (re: RegExp) => [...(re.exec(sql)?.[1] ?? '').matchAll(/'([a-z_]+)'/g)].map((m) => m[1]);
    expect(list(/p_zone not in \(([^)]*)\)/)).toEqual([...ZONES]);
    expect(list(/p_type not in \(([^)]*)\)/)).toEqual([...TYPES]);
  });
});

describe('prompt anti-faux positifs', () => {
  it('seuil de confiance à 85 % et règles sur les reflets, l\'eau et la saleté', () => {
    expect(CONFIDENCE_THRESHOLD).toBe(0.85);
    const prompt = inspectPrompt('retour', []);
    for (const word of ['reflet', 'nuages', 'poteaux', 'bâtiments', 'goutte', 'poussière', 'saleté', '0,85', 'DÉPART']) expect(prompt).toContain(word);
    expect(prompt).not.toContain('0,75');
  });
  it('les dommages discrets (0,5 à 0,85) sont signalés « à vérifier », avec des consignes sur les déformations de carrosserie', () => {
    const prompt = inspectPrompt('retour', []);
    for (const word of ['0,5', 'POSSIBLE', 'jamais facturé', 'Déformations', 'jeux entre panneaux', 'bosse', 'jante_frottee', 'zone jante de CETTE roue', 'sur chaque photo de FACE', 'hernie', 'jante_avant_gauche', 'BONNE roue']) expect(prompt).toContain(word);
  });
  it('un dommage sous 85 % part « à vérifier »', () => {
    const refs = new Set(['P1']);
    const mk = (confidence: number) => ({ findings: [{ zone: 'portiere_arriere_droit', type: 'rayure', severity: 'grave', confidence, photo_ref: 'P1', bbox: null, match: 'new' }], quality: {} });
    expect(sanitizeInspection(mk(0.84), refs, new Set())!.findings[0].to_verify).toBe(true);
    expect(sanitizeInspection(mk(0.9), refs, new Set())!.findings[0].to_verify).toBe(false);
  });
});

describe('cadrage jugé par le serveur (reculez / rapprochez-vous)', () => {
  const base = { car_visible: true, face: 'avant', sharp: true, sharpness: 0.9, lighting: 'ok', plate: null, dirty: false };
  it('voiture coupée ou trop petite : photo refusée avec la bonne consigne', () => {
    expect(judgePhoto({ ...base, framing: 'cut_off' }, 'face')).toMatchObject({ validation: 'refusee', reasons: ['cut_off'] });
    expect(judgePhoto({ ...base, framing: 'too_far' }, 'face')).toMatchObject({ validation: 'refusee', reasons: ['too_far'] });
  });
  it('cadrage correct ou absent (anciennes réponses) : photo acceptée', () => {
    expect(judgePhoto({ ...base, framing: 'ok' }, 'face').validation).toBe('valide');
    expect(judgePhoto(base, 'face').validation).toBe('valide');
  });
  it('roue, intérieur et gros plan : le cadrage n\'est jamais jugé', () => {
    for (const kind of ['wheel', 'interior', 'closeup'] as const) expect(judgePhoto({ ...base, framing: 'cut_off' }, kind).validation).toBe('valide');
  });
  it('réponse de l\'IA nettoyée : valeur inconnue = cadrage correct', () => {
    expect(sanitizePhotoCheck({ ...base, framing: 'bizarre' })?.framing).toBe('ok');
    expect(sanitizePhotoCheck({ ...base, framing: 'too_far' })?.framing).toBe('too_far');
  });
});

describe('face déduite de constats simples sur l\'image', () => {
  const base = { car_visible: true, sharp: true, sharpness: 0.9, lighting: 'ok', plate: null, dirty: false, framing: 'ok' };
  it('les 8 faces du tour', () => {
    const cases: [string, string, string, string][] = [
      ['avant', 'centre', 'aucun', 'avant'], ['avant', 'droite', 'aucun', 'avant_droit'], ['avant', 'gauche', 'aucun', 'avant_gauche'],
      ['arriere', 'centre', 'aucun', 'arriere'], ['arriere', 'gauche', 'aucun', 'arriere_droit'], ['arriere', 'droite', 'aucun', 'arriere_gauche'],
      ['aucun', 'centre', 'droite', 'droite'], ['aucun', 'centre', 'gauche', 'gauche'],
    ];
    for (const [end, pos, front, face] of cases) expect(faceFromView('exterieur', end, pos, front)).toBe(face);
  });
  it('arrière droit et arrière gauche ne se confondent pas : l\'arrière à GAUCHE de la photo = côté droit de la voiture', () => {
    expect(faceFromView('exterieur', 'arriere', 'gauche', 'aucun')).toBe('arriere_droit');
    expect(faceFromView('exterieur', 'arriere', 'droite', 'aucun')).toBe('arriere_gauche');
  });
  it('intérieur, roue, autre : tels quels ; incohérent ou inconnu : « inconnue »', () => {
    expect(faceFromView('interieur', 'aucun', 'centre', 'aucun')).toBe('interieur');
    expect(faceFromView('roue', 'avant', 'droite', 'aucun')).toBe('roue');
    expect(faceFromView('exterieur', 'aucun', 'centre', 'aucun')).toBe('inconnue');
    expect(faceFromView('exterieur', 'avant', 'milieu', 'aucun')).toBe('inconnue');
    expect(faceFromView('bizarre', 'avant', 'droite', 'aucun')).toBe('inconnue');
  });
  it('réponse de l\'IA nettoyée : la face est déduite, une ancienne réponse « face » reste acceptée', () => {
    expect(sanitizePhotoCheck({ ...base, view: 'exterieur', end: 'arriere', end_in_photo: 'gauche', front_points: 'aucun' })?.face).toBe('arriere_droit');
    expect(sanitizePhotoCheck({ ...base, view: 'exterieur', end: 'zzz', end_in_photo: 'gauche', front_points: 'aucun' })?.face).toBe('inconnue');
    expect(sanitizePhotoCheck({ ...base, face: 'arriere_gauche' })?.face).toBe('arriere_gauche');
  });
  it('la consigne demande des constats sur l\'IMAGE (gauche/droite de la photo), pas dans le repère de la voiture', () => {
    expect(VALIDATE_PROMPT).toContain('côté gauche ou côté droit de l\'IMAGE');
    expect(VALIDATE_PROMPT).toContain('vers quel côté de la PHOTO pointe l\'AVANT');
  });
});

describe('est-ce la bonne voiture ? (plaque lue comparée à celle de la location)', () => {
  const expected = '8921 | ب | 14';
  it('même plaque, même numéro avec la lettre mal lue ou chiffres arabes : bonne voiture', () => {
    expect(plateCheck('8921 | ب | 14', expected)).toBe('match');
    expect(plateCheck('8921-14', expected)).toBe('match');
    expect(plateCheck('8921 | أ | 14', expected)).toBe('match');
    expect(plateCheck('٨٩٢١ | ب | ١٤', expected)).toBe('match');
  });
  it('un seul chiffre de différence : « close » (lecture probablement erronée), pas d\'alarme', () => {
    expect(plateCheck('8921 | ب | 15', expected)).toBe('close');
    expect(plateCheck('8921 | ب | 1', expected)).toBe('close');
  });
  it('plusieurs chiffres différents : « mismatch » (peut-être une autre voiture)', () => {
    expect(plateCheck('1234 | ب | 14', expected)).toBe('mismatch');
    expect(plateCheck('5555 | د | 6', expected)).toBe('mismatch');
  });
  it('plaque illisible, trop partielle ou attendue inexploitable : aucun verdict', () => {
    expect(plateCheck(null, expected)).toBeNull();
    expect(plateCheck('', expected)).toBeNull();
    expect(plateCheck('89', expected)).toBeNull();
    expect(plateCheck('8921 | ب | 14', null)).toBeNull();
    expect(plateCheck('8921 | ب | 14', 'WW-AB')).toBeNull();
  });
  it('chiffres seuls d\'une plaque', () => {
    expect(plateDigits('8921 | ب | 14')).toBe('892114');
    expect(plateDigits('٨٩٢١ ب ١٤')).toBe('892114');
    expect(plateDigits(null)).toBe('');
  });
});

describe('lectures sur la photo (tableau de bord, propreté)', () => {
  const base = { car_visible: true, view: 'interieur', end: 'aucun', end_in_photo: 'centre', front_points: 'aucun', sharp: true, sharpness: 0.9, lighting: 'ok', plate: null, dirty: false, framing: 'ok' };
  it('kilométrage et carburant : valeurs plausibles seulement', () => {
    expect(sanitizePhotoCheck({ ...base, odometer: 49470.4, fuel_eighths: 4 })).toMatchObject({ odometer: 49470, fuel_eighths: 4 });
    expect(sanitizePhotoCheck({ ...base, odometer: -5, fuel_eighths: 9 })).toMatchObject({ odometer: null, fuel_eighths: null });
    expect(sanitizePhotoCheck({ ...base, odometer: 5_000_000, fuel_eighths: 'plein' })).toMatchObject({ odometer: null, fuel_eighths: null });
    expect(sanitizePhotoCheck(base)).toMatchObject({ odometer: null, fuel_eighths: null });
  });
  it('propreté : valeur de la liste, sinon « inconnu »', () => {
    expect(sanitizePhotoCheck({ ...base, cleanliness: 'tres_sale' })?.cleanliness).toBe('tres_sale');
    expect(sanitizePhotoCheck({ ...base, cleanliness: 'crasseux' })?.cleanliness).toBe('inconnu');
    expect(sanitizePhotoCheck(base)?.cleanliness).toBe('inconnu');
  });
  it('la consigne demande de lire le compteur et la propreté', () => {
    expect(VALIDATE_PROMPT).toContain('odometer et fuel_eighths');
    expect(VALIDATE_PROMPT).toContain('cleanliness');
    expect(VALIDATE_PROMPT).toContain('tissu sombre');
    expect(VALIDATE_PROMPT).toContain('En cas de doute entre « propre » et « sale »');
  });
});

describe('vue de l\'intérieur reconnue par l\'IA', () => {
  const base = { car_visible: true, view: 'interieur', end: 'aucun', end_in_photo: 'centre', front_points: 'aucun', sharp: true, sharpness: 0.9, lighting: 'ok', plate: null, dirty: false, framing: 'ok', cleanliness: 'propre', odometer: null, fuel_eighths: null };
  it('les 4 vues : tableau de bord, sièges avant, sièges arrière, coffre', () => {
    const cases: [string, string][] = [['tableau_de_bord', 'tableau_de_bord'], ['sieges_avant', 'siege_avant_gauche'], ['sieges_arriere', 'banquette_arriere'], ['coffre', 'coffre_interieur']];
    for (const [view, angle] of cases) expect(judgePhoto(sanitizePhotoCheck({ ...base, interior_view: view })!, 'interior').detectedInterior).toBe(angle);
  });
  it('une photo de coffre n\'est pas rangée sous les sièges : seule la vue reconnue compte', () => {
    expect(judgePhoto(sanitizePhotoCheck({ ...base, interior_view: 'coffre' })!, 'interior')).toMatchObject({ validation: 'valide', detectedInterior: 'coffre_interieur' });
  });
  it('vue inconnue, « autre » ou valeur invalide : aucune vue reconnue (on retombe sur la vue visée)', () => {
    for (const v of ['inconnu', 'autre', 'garage', undefined]) expect(judgePhoto(sanitizePhotoCheck({ ...base, interior_view: v })!, 'interior').detectedInterior).toBeNull();
  });
  it('la vue d\'intérieur n\'est reconnue que pour une photo d\'intérieur', () => {
    expect(judgePhoto(sanitizePhotoCheck({ ...base, interior_view: 'coffre' })!, 'closeup').detectedInterior).toBeNull();
    expect(judgePhoto(sanitizePhotoCheck({ ...base, interior_view: 'coffre' })!, 'wheel').detectedInterior).toBeNull();
  });
  it('photo d\'intérieur qui montre en fait l\'extérieur : refusée (mauvaise vue)', () => {
    const outside = sanitizePhotoCheck({ ...base, view: 'exterieur', end: 'avant', end_in_photo: 'centre', interior_view: 'inconnu' })!;
    expect(judgePhoto(outside, 'interior')).toMatchObject({ validation: 'refusee', reasons: ['wrong_view'] });
  });
  it('la consigne explique les 4 vues', () => {
    expect(VALIDATE_PROMPT).toContain('interior_view');
    expect(VALIDATE_PROMPT).toContain('coffre');
  });
});

describe('propreté de l\'intérieur : consigne dédiée', () => {
  it('une seule question, tissu sombre, doute = sale, et une phrase d\'explication', () => {
    for (const word of ['UNIQUEMENT', 'SOMBRE', 'peluches', 'Au moindre doute', 'sale', 'reason']) expect(CLEANLINESS_PROMPT).toContain(word);
  });
  it('lit un niveau valide et sa raison ; refuse le reste', () => {
    expect(sanitizeCleanliness({ cleanliness: 'sale', reason: ' Poussière sur l\'assise ' })).toEqual({ level: 'sale', reason: 'Poussière sur l\'assise' });
    expect(sanitizeCleanliness({ cleanliness: 'propre', reason: '' })).toEqual({ level: 'propre', reason: null });
    expect(sanitizeCleanliness({ cleanliness: 'nickel', reason: 'x' })).toBeNull();
    expect(sanitizeCleanliness(null)).toBeNull();
  });
});
