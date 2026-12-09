// M3ak — inspection v2 : vocabulaire, consignes de l'IA, schémas, nettoyage des réponses, notation et coût.
// Module PUR (aucun import, aucune API propre à Deno ou à Node) : il est utilisé par les fonctions serveur `validate-photo` et
// `inspect-vehicle`, par l'application (tests) et par `npm run eval:inspection`. Il n'y a donc qu'UNE définition du prompt et des
// schémas, dont la version est enregistrée sur chaque inspection.

export const PROMPT_VERSION = 'insp-2.3.0';

/** Les 8 faces du tour, dans l'ordre du tour (sens des aiguilles d'une montre, face à l'avant au départ). */
export const FACES = ['avant', 'avant_droit', 'droite', 'arriere_droit', 'arriere', 'arriere_gauche', 'gauche', 'avant_gauche'] as const;
export type Face = (typeof FACES)[number];
/** Angle enregistré en base (type `photo_angle`) pour chaque face. */
export const ANGLE_OF_FACE: Record<Face, string> = {
  avant: 'avant', avant_droit: 'avant_droit', droite: 'lateral_droit', arriere_droit: 'arriere_droit',
  arriere: 'arriere', arriere_gauche: 'arriere_gauche', gauche: 'lateral_gauche', avant_gauche: 'avant_gauche',
};
export const FACE_OF_ANGLE: Record<string, Face> = Object.fromEntries(Object.entries(ANGLE_OF_FACE).map(([face, angle]) => [angle, face as Face]));
export const WHEELS = ['jante_avant_droit', 'jante_avant_gauche', 'jante_arriere_droit', 'jante_arriere_gauche'] as const;
export const INTERIOR_SHOTS = ['tableau_de_bord', 'sieges_avant', 'sieges_arriere', 'coffre'] as const;
export type InteriorShot = (typeof INTERIOR_SHOTS)[number];
export const ANGLE_OF_INTERIOR: Record<InteriorShot, string> = { tableau_de_bord: 'tableau_de_bord', sieges_avant: 'siege_avant_gauche', sieges_arriere: 'banquette_arriere', coffre: 'coffre_interieur' };

/** Une face est « verte » à partir de ce nombre de photos nettes validées par le serveur. */
export const PHOTOS_PER_FACE = 3;

/** Convertit un nom de face ou un angle en face (null si inconnu). */
export function asFace(value: string | null | undefined): Face | null {
  if (!value) return null;
  if ((FACES as readonly string[]).includes(value)) return value as Face;
  return FACE_OF_ANGLE[value] ?? null;
}

export type PhotoFaceInfo = { angle: string; kind: string; detectedFace: string | null };
/**
 * Face à laquelle une photo extérieure appartient : celle RECONNUE par le serveur si elle existe, sinon la face visée.
 * L'angle visé reste enregistré tel quel pour l'historique ; c'est cette face-là qui compte pour le tour et pour l'analyse.
 * Roues, intérieur et gros plans n'ont pas de face (null).
 */
export function effectiveFace(photo: PhotoFaceInfo): Face | null {
  if (photo.kind !== 'face' || !FACE_OF_ANGLE[photo.angle]) return null;
  return asFace(photo.detectedFace) ?? FACE_OF_ANGLE[photo.angle];
}

/** Étiquette de la photo envoyée à l'IA : la face RECONNUE, jamais l'angle visé s'ils diffèrent. */
export function photoLabel(photo: PhotoFaceInfo): string {
  const face = effectiveFace(photo);
  if (face) return `face ${face}`;
  if (photo.kind === 'closeup') return 'gros plan';
  if (photo.angle.startsWith('jante_')) return `roue ${photo.angle.replace('jante_', '')}`;
  return photo.angle;
}

export const ZONES = [
  'pare_choc_avant', 'pare_choc_arriere', 'capot', 'toit', 'coffre', 'aile_avant_gauche', 'aile_avant_droit', 'aile_arriere_gauche', 'aile_arriere_droit',
  'portiere_avant_gauche', 'portiere_avant_droit', 'portiere_arriere_gauche', 'portiere_arriere_droit', 'pare_brise', 'lunette_arriere', 'vitre',
  'retroviseur_gauche', 'retroviseur_droit', 'calandre', 'phare_avant', 'feu_arriere', 'bas_de_caisse',
  'jante_avant_gauche', 'jante_avant_droit', 'jante_arriere_gauche', 'jante_arriere_droit',
  'tableau_de_bord', 'siege_avant', 'siege_arriere', 'coffre_interieur', 'interieur', 'autre',
] as const;
/** Faces depuis lesquelles une zone de carrosserie est visible (zones sans entrée, ou photos sans face : aucune vérification). */
const LEFT = { aile_avant_gauche: ['gauche', 'avant_gauche', 'avant'], portiere_avant_gauche: ['gauche', 'avant_gauche', 'arriere_gauche'], portiere_arriere_gauche: ['gauche', 'arriere_gauche', 'avant_gauche'], aile_arriere_gauche: ['gauche', 'arriere_gauche', 'arriere'], retroviseur_gauche: ['gauche', 'avant_gauche', 'arriere_gauche'] } as const;
const RIGHT = { aile_avant_droit: ['droite', 'avant_droit', 'avant'], portiere_avant_droit: ['droite', 'avant_droit', 'arriere_droit'], portiere_arriere_droit: ['droite', 'arriere_droit', 'avant_droit'], aile_arriere_droit: ['droite', 'arriere_droit', 'arriere'], retroviseur_droit: ['droite', 'avant_droit', 'arriere_droit'] } as const;
export const ZONE_VISIBLE_FROM: Record<string, readonly string[]> = {
  ...LEFT, ...RIGHT,
  pare_choc_avant: ['avant', 'avant_droit', 'avant_gauche'], calandre: ['avant', 'avant_droit', 'avant_gauche'], phare_avant: ['avant', 'avant_droit', 'avant_gauche', 'droite', 'gauche'],
  capot: ['avant', 'avant_droit', 'avant_gauche', 'droite', 'gauche'], pare_brise: ['avant', 'avant_droit', 'avant_gauche', 'droite', 'gauche'],
  pare_choc_arriere: ['arriere', 'arriere_droit', 'arriere_gauche'], coffre: ['arriere', 'arriere_droit', 'arriere_gauche', 'droite', 'gauche'],
  feu_arriere: ['arriere', 'arriere_droit', 'arriere_gauche', 'droite', 'gauche'], lunette_arriere: ['arriere', 'arriere_droit', 'arriere_gauche', 'droite', 'gauche'],
};
/** Vrai si la zone peut être vue depuis cette face ; sans règle connue ou sans face, on ne conclut pas (vrai). */
export function zoneCompatible(zone: string, face: Face | null): boolean {
  const allowed = ZONE_VISIBLE_FROM[zone];
  return !allowed || face === null || allowed.includes(face);
}

export const TYPES = ['rayure', 'bosse', 'eclat', 'fissure', 'jante_frottee', 'tache', 'brulure', 'piece_manquante'] as const;
export const SEVERITIES = ['leger', 'modere', 'grave'] as const;
/** En dessous, la détection est marquée « à vérifier de vos yeux ». */
export const CONFIDENCE_THRESHOLD = 0.85;
export const LIGHTING = ['ok', 'sombre', 'surexposee'] as const;

export type Severity = (typeof SEVERITIES)[number];
export type BBox = { x: number; y: number; w: number; h: number };

// ------------------------------------------------------------------ contrôle d'UNE photo (validate-photo)
/** Cadrage jugé par l'IA : voiture coupée par un bord, trop petite dans l'image, ou correct. */
export const FRAMINGS = ['ok', 'cut_off', 'too_far'] as const;
/** Que montre une photo de l'INTÉRIEUR ? (reconnu par l'IA : l'app ne se fie pas à la vue que l'employé visait) */
export const INTERIOR_VIEWS = ['tableau_de_bord', 'sieges_avant', 'sieges_arriere', 'coffre', 'autre', 'inconnu'] as const;

/** Propreté lue sur une photo (sert à PRÉREMPLIR le formulaire, jamais à décider). */
export const CLEANLINESS_LEVELS = ['propre', 'sale', 'tres_sale', 'inconnu'] as const;
/** La face est DÉDUITE de trois réponses simples (vue, avant/arrière, côté) : bien plus fiable que choisir parmi 8 libellés composés. */
export const VIEWS = ['exterieur', 'interieur', 'roue', 'autre', 'inconnue'] as const;
export const ENDS = ['avant', 'arriere', 'aucun'] as const;
/** Où est l'extrémité visible dans l'IMAGE (gauche/droite de la photo) ; vers où pointe l'avant dans l'image (profil). */
export const PHOTO_SIDES = ['gauche', 'droite', 'centre'] as const;
export const FRONT_POINTS = ['gauche', 'droite', 'aucun'] as const;

/**
 * Face reconnue à partir de simples constats sur l'IMAGE (plus fiables que raisonner dans le repère de la voiture) :
 *  - avant visible à DROITE de la photo → on voit le côté droit (avant droit) ; à GAUCHE → avant gauche ;
 *  - arrière visible à GAUCHE de la photo → côté droit (arrière droit) ; à DROITE → arrière gauche ;
 *  - profil pur : l'avant pointe vers la DROITE de la photo → côté droit ; vers la GAUCHE → côté gauche.
 * « inconnue » si les réponses sont incohérentes.
 */
export function faceFromView(view: string, end: string, endInPhoto: string, frontPoints: string): string {
  if (view !== 'exterieur') return (VIEWS as readonly string[]).includes(view) ? view : 'inconnue';
  if (end === 'avant') return ({ droite: 'avant_droit', gauche: 'avant_gauche', centre: 'avant' } as Record<string, string>)[endInPhoto] ?? 'inconnue';
  if (end === 'arriere') return ({ gauche: 'arriere_droit', droite: 'arriere_gauche', centre: 'arriere' } as Record<string, string>)[endInPhoto] ?? 'inconnue';
  if (end === 'aucun') return ({ droite: 'droite', gauche: 'gauche' } as Record<string, string>)[frontPoints] ?? 'inconnue';
  return 'inconnue';
}
export const VALIDATE_PROMPT = `Tu contrôles UNE photo prise pendant l'inspection d'une voiture de location. Réponds uniquement au JSON demandé.
- car_visible : true si une voiture (ou la partie demandée de la voiture) est clairement visible.
- view : « exterieur » si la photo montre la carrosserie extérieure de la voiture ; « interieur » pour l'habitacle ou le coffre ; « roue » pour un gros plan sur une roue ; « autre » sinon ; « inconnue » si tu ne peux pas le dire.
- end (seulement si view = exterieur) : « avant » si l'AVANT de la voiture est visible (pare-chocs avant, calandre, phares, pare-brise) ; « arriere » si l'ARRIÈRE est visible (coffre, feux arrière, lunette arrière) ; « aucun » si on ne voit que le côté de la voiture (vue de profil pure).
- end_in_photo (seulement si view = exterieur et end = avant ou arriere) : où se trouve, dans la PHOTO (côté gauche ou côté droit de l'IMAGE, pas de la voiture), la face avant ou arrière visible, par rapport au flanc de la voiture. Vue de trois quarts : le pare-chocs visible est à « gauche » ou à « droite » de l'image et les portières et roues sont de l'autre côté. « centre » si la voiture est vue de face ou de dos bien droite, sans flanc visible.
- front_points (seulement pour un profil pur, end = aucun) : vers quel côté de la PHOTO pointe l'AVANT de la voiture (capot, calandre) : « gauche » ou « droite ». Sinon « aucun ».
- sharp : true si la photo est assez nette pour voir une rayure fine ; sharpness : de 0 (très floue) à 1 (très nette).
- lighting : « ok », « sombre » (trop sombre pour voir les dommages) ou « surexposee » (reflets ou soleil qui cachent la carrosserie).
- plate : le numéro de la plaque d'immatriculation si elle est lisible, sinon null. N'invente jamais un numéro.
- dirty : true si la voiture est très sale (boue, poussière épaisse) au point de cacher des rayures.
- interior_view (seulement si view = interieur) : ce que montre la photo : « tableau_de_bord » (volant, compteur, écran central, console), « sieges_avant » (sièges conducteur et passager), « sieges_arriere » (banquette arrière), « coffre » (espace de chargement à l'arrière), « autre » sinon ; « inconnu » si tu ne peux pas le dire. Pour toute photo hors intérieur : « inconnu ».
- cleanliness : propreté de ce qui est visible sur la photo : « propre », « sale » (poussière, traces, miettes, poils, quelques taches) ou « tres_sale » (boue épaisse, grosses taches, déchets) ; « inconnu » si tu ne peux pas le dire. Pour une photo d'INTÉRIEUR, regarde précisément les sièges, coussins, tapis de sol et le coffre : une tache, une auréole, des traces ou des miettes visibles sur un siège ou un coussin = « sale », même légère ; ne réponds « propre » que si tout est net et sans tache. Sur un tissu sombre, la poussière, les peluches, les poils, les miettes, les auréoles claires et les zones brillantes ou usées se voient en clair : si tu en vois, réponds « sale ». En cas de doute entre « propre » et « sale » pour un intérieur, réponds « sale » (l'employé corrigera).
- odometer et fuel_eighths : SEULEMENT pour une photo de tableau de bord (compteur) : odometer = le kilométrage total affiché (nombre entier, null si illisible) ; fuel_eighths = le niveau de carburant en huitièmes, de 0 (vide) à 8 (plein), null si illisible. N'invente rien. Pour toute autre photo : null.
- framing : « cut_off » si la voiture est coupée par un bord de la photo (une partie du véhicule manque), « too_far » si la voiture occupe moins d'un tiers de la largeur de la photo, « ok » sinon. Pour une photo de roue, d'intérieur ou un gros plan, réponds toujours « ok ».`;

export const VALIDATE_SCHEMA = {
  type: 'OBJECT',
  properties: {
    car_visible: { type: 'BOOLEAN' },
    view: { type: 'STRING', enum: [...VIEWS] },
    end: { type: 'STRING', enum: [...ENDS] },
    end_in_photo: { type: 'STRING', enum: [...PHOTO_SIDES] },
    front_points: { type: 'STRING', enum: [...FRONT_POINTS] },
    sharp: { type: 'BOOLEAN' },
    sharpness: { type: 'NUMBER' },
    lighting: { type: 'STRING', enum: [...LIGHTING] },
    plate: { type: 'STRING', nullable: true },
    dirty: { type: 'BOOLEAN' },
    framing: { type: 'STRING', enum: [...FRAMINGS] },
    interior_view: { type: 'STRING', enum: [...INTERIOR_VIEWS] },
    cleanliness: { type: 'STRING', enum: [...CLEANLINESS_LEVELS] },
    odometer: { type: 'INTEGER', nullable: true },
    fuel_eighths: { type: 'INTEGER', nullable: true },
  },
  required: ['car_visible', 'view', 'end', 'end_in_photo', 'front_points', 'sharp', 'sharpness', 'lighting', 'plate', 'dirty', 'framing', 'interior_view', 'cleanliness', 'odometer', 'fuel_eighths'],
} as const;

export type PhotoCheck = { car_visible: boolean; face: string; sharp: boolean; sharpness: number; lighting: string; plate: string | null; dirty: boolean; framing?: string; view?: string; interior_view?: string; cleanliness?: string; odometer?: number | null; fuel_eighths?: number | null };
export type PhotoVerdict = { validation: 'valide' | 'refusee'; reasons: string[]; detectedFace: string | null; detectedInterior: string | null; plate: string | null; dirty: boolean };

const clamp = (value: unknown, min: number, max: number): number => {
  const n = typeof value === 'number' && Number.isFinite(value) ? value : min;
  return Math.min(max, Math.max(min, n));
};

/**
 * Propreté d'une photo d'INTÉRIEUR : une consigne dédiée (une seule question), avec le modèle de l'analyse (plus précis que celui du contrôle rapide).
 * Une saleté fine sur un tissu sombre se rate dès qu'elle n'est qu'un champ parmi quinze dans le contrôle général.
 */
export const CLEANLINESS_PROMPT = `Tu évalues UNIQUEMENT la propreté de l'intérieur d'une voiture de location, d'après la photo.
Une voiture de location doit être rendue propre. Examine précisément : l'assise et le dossier des sièges et coussins, les tapis de sol, la console, le coffre.
- Sur un tissu SOMBRE, tout ce qui est clair se voit : poussière, peluches, fils, poils, miettes, sable, auréoles et taches claires, traces de frottement brillantes. Sur un tissu CLAIR, cherche les taches sombres, auréoles, traînées.
- « propre » : seulement si les surfaces sont uniformes, sans aucune trace, tache, poussière ni miette visibles.
- « sale » : poussière visible, peluches, poils, miettes, traces, auréoles ou quelques taches. Au moindre doute entre propre et sale, réponds « sale ».
- « tres_sale » : taches importantes, déchets, boue, sable en quantité, odeur probable de saleté ancienne.
- « inconnu » : seulement si la photo ne montre pas l'intérieur ou est inexploitable.
Dans reason, écris en une phrase ce que tu vois (zone et nature de la saleté, ou « surfaces uniformes »). N'invente rien.
Réponds uniquement au JSON demandé.`;

export const CLEANLINESS_SCHEMA = {
  type: 'OBJECT',
  properties: { cleanliness: { type: 'STRING', enum: [...CLEANLINESS_LEVELS] }, reason: { type: 'STRING' } },
  required: ['cleanliness', 'reason'],
} as const;

export type CleanlinessCheck = { level: 'propre' | 'sale' | 'tres_sale' | 'inconnu'; reason: string | null };
export function sanitizeCleanliness(raw: unknown): CleanlinessCheck | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const level = (CLEANLINESS_LEVELS as readonly string[]).includes(r.cleanliness as string) ? (r.cleanliness as CleanlinessCheck['level']) : null;
  if (!level) return null;
  return { level, reason: typeof r.reason === 'string' && r.reason.trim() ? r.reason.trim().slice(0, 200) : null };
}

/** Nettoie la réponse du contrôle d'une photo (valeurs hors liste ignorées). */
export function sanitizePhotoCheck(raw: unknown): PhotoCheck | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const faces: readonly string[] = [...FACES, 'interieur', 'roue', 'autre', 'inconnue'];
  if (typeof r.car_visible !== 'boolean' || typeof r.sharp !== 'boolean') return null;
  // Nouvelle réponse (vue + avant/arrière + côté) ; ancienne réponse (face directe) acceptée pour les enregistrements et tests existants.
  const face = typeof r.view === 'string' ? faceFromView(r.view, String(r.end), String(r.end_in_photo), String(r.front_points)) : typeof r.face === 'string' && faces.includes(r.face) ? r.face : 'inconnue';
  return {
    car_visible: r.car_visible,
    face,
    view: typeof r.view === 'string' && (VIEWS as readonly string[]).includes(r.view) ? r.view : undefined,
    interior_view: typeof r.interior_view === 'string' && (INTERIOR_VIEWS as readonly string[]).includes(r.interior_view) ? r.interior_view : 'inconnu',
    sharp: r.sharp,
    sharpness: clamp(r.sharpness, 0, 1),
    lighting: typeof r.lighting === 'string' && (LIGHTING as readonly string[]).includes(r.lighting) ? r.lighting : 'ok',
    plate: typeof r.plate === 'string' && r.plate.trim() ? r.plate.trim().slice(0, 20) : null,
    dirty: r.dirty === true,
    framing: typeof r.framing === 'string' && (FRAMINGS as readonly string[]).includes(r.framing) ? r.framing : 'ok',
    cleanliness: typeof r.cleanliness === 'string' && (CLEANLINESS_LEVELS as readonly string[]).includes(r.cleanliness) ? r.cleanliness : 'inconnu',
    odometer: typeof r.odometer === 'number' && Number.isFinite(r.odometer) && r.odometer >= 0 && r.odometer <= 2_000_000 ? Math.round(r.odometer) : null,
    fuel_eighths: typeof r.fuel_eighths === 'number' && Number.isFinite(r.fuel_eighths) && r.fuel_eighths >= 0 && r.fuel_eighths <= 8 ? Math.round(r.fuel_eighths) : null,
  };
}

/**
 * Décide si la photo est acceptée. La face reconnue par le serveur FAIT FOI (elle corrige la dérive des capteurs du téléphone) :
 * une photo nette et bien éclairée n'est pas refusée parce que la face attendue était une autre.
 */
export function judgePhoto(check: PhotoCheck, kind: 'face' | 'wheel' | 'interior' | 'closeup'): PhotoVerdict {
  const reasons: string[] = [];
  if (!check.car_visible) reasons.push('no_car');
  if (!check.sharp || check.sharpness < 0.35) reasons.push('blurry');
  if (check.lighting === 'sombre') reasons.push('too_dark');
  if (check.lighting === 'surexposee') reasons.push('overexposed');
  if (kind === 'face' && ['interieur', 'roue'].includes(check.face)) reasons.push('wrong_view');
  // Photo d'intérieur qui montre en fait l'extérieur de la voiture : refusée (mauvaise vue).
  if (kind === 'interior' && check.view === 'exterieur') reasons.push('wrong_view');
  // Cadrage (faces du tour seulement) : l'employé sait tout de suite s'il doit reculer ou se rapprocher.
  if (kind === 'face' && check.framing === 'cut_off') reasons.push('cut_off');
  if (kind === 'face' && check.framing === 'too_far') reasons.push('too_far');
  const detected = (FACES as readonly string[]).includes(check.face) ? check.face : null;
  // Vue d'intérieur RECONNUE (tableau de bord, sièges avant, sièges arrière, coffre) : c'est elle qui compte, pas la vue visée par l'employé.
  const detectedInterior = kind === 'interior' && (INTERIOR_SHOTS as readonly string[]).includes(check.interior_view ?? '') ? ANGLE_OF_INTERIOR[check.interior_view as InteriorShot] : null;
  return { validation: reasons.length === 0 ? 'valide' : 'refusee', reasons, detectedFace: detected, detectedInterior, plate: check.plate, dirty: check.dirty };
}

/** Plaque comparée sans espaces, tirets, barres, ni majuscules ; les chiffres et la lettre arabe doivent correspondre. */
export function normalizePlate(plate: string | null | undefined): string {
  return (plate ?? '').toLowerCase().replace(/[\s|\-–./‎‏]/g, '');
}
export function platesMatch(read: string | null | undefined, expected: string | null | undefined): boolean {
  const a = normalizePlate(read);
  const b = normalizePlate(expected);
  return a.length > 0 && b.length > 0 && a === b;
}

/** Résultat de la comparaison de la plaque lue sur une photo avec la plaque de la voiture de la location. */
export type PlateCheck = 'match' | 'close' | 'mismatch';

const ARABIC_DIGITS = '٠١٢٣٤٥٦٧٨٩';
/** Chiffres seuls d'une plaque (chiffres arabes convertis) : le numéro et la wilaya, sans la lettre, plus difficile à lire. */
export const plateDigits = (plate: string | null | undefined): string => (plate ?? '').replace(/[٠-٩]/g, (d) => String(ARABIC_DIGITS.indexOf(d))).replace(/\D/g, '');

function editDistance(a: string, b: string): number {
  const row = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    let diagonal = row[0];
    row[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const above = row[j];
      row[j] = Math.min(row[j] + 1, row[j - 1] + 1, diagonal + (a[i - 1] === b[j - 1] ? 0 : 1));
      diagonal = above;
    }
  }
  return row[b.length];
}

/**
 * Est-ce la bonne voiture ? Même plaque (ou même numéro, lettre mal lue) = « match » ; un seul chiffre de différence = « close » (lecture probablement
 * erronée : à vérifier, sans alarme) ; sinon « mismatch » (peut-être une autre voiture). `null` si on ne peut pas juger (plaque illisible, trop partielle,
 * ou plaque attendue sans assez de chiffres).
 */
export function plateCheck(read: string | null | undefined, expected: string | null | undefined): PlateCheck | null {
  const r = normalizePlate(read);
  const e = normalizePlate(expected);
  if (!r || !e) return null;
  if (r === e) return 'match';
  const dr = plateDigits(read);
  const de = plateDigits(expected);
  if (de.length < 3 || dr.length < 3) return null;
  if (dr === de) return 'match';
  return editDistance(dr, de) <= 1 ? 'close' : 'mismatch';
}

// ------------------------------------------------------------------ analyse complète (inspect-vehicle)
export type KnownDamage = { id: string; zone: string; type: string; gravite: string };

export function inspectPrompt(mode: 'reference' | 'depart' | 'retour', known: KnownDamage[]): string {
  const knownText = known.length
    ? `Dommages DÉJÀ CONNUS de cette voiture (ne les signale pas comme nouveaux ; mets leur identifiant dans match) :\n${known.map((d) => `- ${d.id} : ${d.type}, ${d.zone}, ${d.gravite}`).join('\n')}`
    : 'Aucun dommage connu pour cette voiture.';
  const task =
    mode === 'retour'
      ? 'C\'est le RETOUR. Des photos du DÉPART de la même location sont fournies (étiquetées DÉPART). Un dommage est « new » seulement s\'il est visible au retour ET absent au départ.'
      : 'C\'est un DÉPART (ou une inspection de référence). Liste tous les dommages visibles ; ceux qui ne figurent pas dans la liste des dommages connus sont « new ».';
  return `Tu es un expert en état des lieux de voitures de location. ${task}
Règles absolues :
- Ne signale JAMAIS comme dommage : un reflet (nuages, poteaux, arbres, bâtiments, autres voitures, ciel sur la carrosserie), une goutte ou une trace d'eau, de la poussière, de la saleté ou de la boue légère, une ombre, une rayure qui part avec un coup de chiffon, un défaut de la photo (flou, grain, compression), ni un élément normal de la voiture (joint, ligne de carrosserie, plaque, autocollant d'origine).
- Un reflet se déplace d'une photo à l'autre alors qu'un vrai dommage reste au même endroit de la carrosserie : si c'est probablement un reflet, ne le signale pas.
- Confiance (0 à 1) : au-dessus de 0,85 = dommage certain, clairement visible. Entre 0,5 et 0,85 = dommage POSSIBLE mais discret : signale-le quand même avec sa vraie confiance, l'employé le vérifiera (il n'est jamais facturé tant qu'il n'est pas confirmé). Sous 0,5, ou si tu penses à un reflet, une ombre ou de la saleté, ne signale rien. N'invente jamais un dommage pour en avoir un.
- Déformations de carrosserie (bosse, choc, accident, même petit) : cherche les reflets qui se déforment ou se tordent sur un panneau, les lignes de carrosserie qui ne sont plus droites ou continues, les jeux entre panneaux inégaux (capot, portières, pare-chocs, ailes), un pare-chocs ou un phare décalé, un pli ou une peinture écaillée ou fissurée autour d'un point d'impact. Un panneau qui paraît légèrement creusé ou gondolé est une « bosse » à signaler, avec une confiance modérée si elle est discrète.
- Roues vues sur les photos de carrosserie : sur chaque photo de FACE, examine aussi les roues visibles (jante ET pneu). Jante : frottement contre un trottoir (arc rayé ou écaillé sur le bord, type jante_frottee), rayures, éclats, fissure, jante tordue. Pneu : coupure, hernie ou bosse sur le flanc, fissure (type fissure ou bosse). Signale-le dans la zone de la BONNE roue (jante_avant_gauche, jante_avant_droit, jante_arriere_gauche, jante_arriere_droit) : le côté se déduit de la face citée (face gauche : roues gauches ; face droite : roues droites ; sur une vue avant ou arrière, d'après le côté de l'image) et avant ou arrière d'après la position de la roue sur la voiture (sur une vue 3/4 avant, la roue avant est la plus proche). Même discret (confiance 0,5 à 0,85 = « à vérifier »). Une roue seulement sale, un reflet, un enjoliveur d'origine ou une roue trop petite ou cachée sur la photo : ne rien signaler.
- Roues (photos « roue … », une par jante, anciennes inspections) : examine la jante de près. Cherche le frottement contre un trottoir (arc rayé ou écaillé sur le bord extérieur : type jante_frottee), les rayures, les éclats de peinture ou de métal, une fissure, une jante tordue ou ébréchée. Signale-le dans la zone jante de CETTE roue, même s'il est discret (confiance 0,5 à 0,85 = « à vérifier »). Une jante simplement sale, un reflet ou un enjoliveur d'origine n'est pas un dommage.
- match : « new » seulement si le dommage est absent des dommages connus ET (au retour) absent des photos du DÉPART ; sinon l'identifiant du dommage connu correspondant. Compare toujours la même zone sous le même angle avant de dire « new ».
- Chaque photo est étiquetée [P1], [P2]… : indique dans photo_ref l'étiquette de la photo où le dommage se voit le mieux, et son cadre (bbox) en proportions de l'image (x, y, w, h entre 0 et 1).
- zone parmi : ${ZONES.join(', ')}. type parmi : ${TYPES.join(', ')}. severity parmi : ${SEVERITIES.join(', ')}.
- plate_read : la plaque lue sur les photos avant et arrière (null si illisible). N'invente rien.
- odometer : le kilométrage lu sur la photo du tableau de bord (entier, null si illisible). fuel_eighths : le niveau de carburant en huitièmes (0 à 8, null si illisible). warning_lights : les voyants allumés (liste de mots courts).
- quality : conditions_difficiles = true si la voiture est très sale, trop sombre ou mal éclairée pour détecter les dommages fins ; reason en une phrase.
${knownText}
Réponds uniquement au JSON demandé.`;
}

export const INSPECT_SCHEMA = {
  type: 'OBJECT',
  properties: {
    plate_read: { type: 'STRING', nullable: true },
    odometer: { type: 'INTEGER', nullable: true },
    fuel_eighths: { type: 'INTEGER', nullable: true },
    warning_lights: { type: 'ARRAY', items: { type: 'STRING' } },
    quality: {
      type: 'OBJECT',
      properties: { conditions_difficiles: { type: 'BOOLEAN' }, reason: { type: 'STRING', nullable: true } },
      required: ['conditions_difficiles', 'reason'],
    },
    findings: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          zone: { type: 'STRING', enum: [...ZONES] },
          type: { type: 'STRING', enum: [...TYPES] },
          severity: { type: 'STRING', enum: [...SEVERITIES] },
          confidence: { type: 'NUMBER' },
          photo_ref: { type: 'STRING' },
          bbox: { type: 'OBJECT', nullable: true, properties: { x: { type: 'NUMBER' }, y: { type: 'NUMBER' }, w: { type: 'NUMBER' }, h: { type: 'NUMBER' } }, required: ['x', 'y', 'w', 'h'] },
          match: { type: 'STRING' },
        },
        required: ['zone', 'type', 'severity', 'confidence', 'photo_ref', 'bbox', 'match'],
      },
    },
  },
  required: ['plate_read', 'odometer', 'fuel_eighths', 'warning_lights', 'quality', 'findings'],
} as const;

export type Finding = { zone: string; type: string; severity: Severity; confidence: number; to_verify: boolean; zoneMismatch: boolean; photoRef: string; bbox: BBox | null; matchId: string | null; isNew: boolean };
export type InspectionResult = {
  plateRead: string | null; odometer: number | null; fuelEighths: number | null; warningLights: string[];
  difficultConditions: boolean; qualityReason: string | null; findings: Finding[];
};

const oneOf = <T extends string>(list: readonly T[], value: unknown): T | null => (typeof value === 'string' && (list as readonly string[]).includes(value) ? (value as T) : null);

function sanitizeBox(raw: unknown): BBox | null {
  if (!raw || typeof raw !== 'object') return null;
  const b = raw as Record<string, unknown>;
  const [x, y, w, h] = [b.x, b.y, b.w, b.h].map((v) => (typeof v === 'number' && Number.isFinite(v) ? v : NaN));
  if ([x, y, w, h].some(Number.isNaN) || w <= 0 || h <= 0) return null;
  const cx = Math.min(1, Math.max(0, x));
  const cy = Math.min(1, Math.max(0, y));
  return { x: cx, y: cy, w: Math.min(1 - cx, w), h: Math.min(1 - cy, h) };
}

/**
 * Nettoie la réponse de l'analyse : valeurs hors liste écartées, photo inconnue écartée, doublons fusionnés, confiance bornée,
 * « à vérifier » sous le seuil. `photoRefs` = les étiquettes réellement envoyées (P1, P2…), `knownIds` = les dommages connus.
 */
export function sanitizeInspection(raw: unknown, photoRefs: ReadonlySet<string>, knownIds: ReadonlySet<string>, photoFaces: ReadonlyMap<string, Face | null> = new Map()): InspectionResult | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  if (!Array.isArray(r.findings)) return null;
  const quality = (r.quality && typeof r.quality === 'object' ? r.quality : {}) as Record<string, unknown>;
  const int = (v: unknown, min: number, max: number): number | null => (typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max ? Math.round(v) : null);
  const seen = new Set<string>();
  const findings: Finding[] = [];
  for (const item of r.findings) {
    if (!item || typeof item !== 'object') continue;
    const f = item as Record<string, unknown>;
    const zone = oneOf(ZONES, f.zone);
    const type = oneOf(TYPES, f.type);
    const severity = oneOf(SEVERITIES, f.severity);
    const photoRef = typeof f.photo_ref === 'string' ? f.photo_ref.replace(/[\[\]\s]/g, '').toUpperCase() : '';
    if (!zone || !type || !severity || !photoRefs.has(photoRef)) continue;
    const matchRaw = typeof f.match === 'string' ? f.match.trim() : 'new';
    const matchId = knownIds.has(matchRaw) ? matchRaw : null;
    const key = `${zone}:${type}:${matchId ?? 'new'}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const confidence = clamp(f.confidence, 0, 1);
    // Une zone qui ne peut pas être vue depuis la face de la photo citée n'est JAMAIS posée en silence : elle part « à vérifier ».
    const zoneMismatch = !zoneCompatible(zone, photoFaces.get(photoRef) ?? null);
    findings.push({ zone, type, severity, confidence, to_verify: confidence < CONFIDENCE_THRESHOLD || zoneMismatch, zoneMismatch, photoRef, bbox: sanitizeBox(f.bbox), matchId, isNew: matchId === null });
  }
  findings.sort((a, b) => Number(b.isNew) - Number(a.isNew) || b.confidence - a.confidence);
  return {
    plateRead: typeof r.plate_read === 'string' && r.plate_read.trim() ? r.plate_read.trim().slice(0, 20) : null,
    odometer: int(r.odometer, 0, 2_000_000),
    fuelEighths: int(r.fuel_eighths, 0, 8),
    warningLights: Array.isArray(r.warning_lights) ? r.warning_lights.filter((w): w is string => typeof w === 'string').map((w) => w.trim().slice(0, 30)).filter(Boolean).slice(0, 12) : [],
    difficultConditions: quality.conditions_difficiles === true,
    qualityReason: typeof quality.reason === 'string' && quality.reason.trim() ? quality.reason.trim().slice(0, 200) : null,
    findings,
  };
}

// ------------------------------------------------------------------ notation (anti-régression) et coût
export type Expected = {
  plate?: string;
  depart?: { odometer?: number; fuel_eighths?: number };
  retour?: { odometer?: number; fuel_eighths?: number };
  damages: { zone: string; type: string; severity: string; new: boolean }[];
};
export type PairScore = {
  expectedNew: number; proposedNew: number; foundNew: number; falseAlarms: number; severityOk: number;
  odometerExact: boolean | null; fuelExact: boolean | null;
};

/** Compare les NOUVEAUX dommages proposés aux nouveaux dommages attendus (zone et type identiques). */
export function scorePair(expected: Expected, result: InspectionResult, side: 'depart' | 'retour' = 'retour'): PairScore {
  const wanted = expected.damages.filter((d) => d.new);
  const proposed = result.findings.filter((f) => f.isNew);
  const used = new Set<number>();
  let found = 0;
  let severityOk = 0;
  for (const damage of wanted) {
    const index = proposed.findIndex((f, i) => !used.has(i) && f.zone === damage.zone && f.type === damage.type);
    if (index >= 0) {
      used.add(index);
      found += 1;
      if (proposed[index].severity === damage.severity) severityOk += 1;
    }
  }
  const reading = expected[side];
  return {
    expectedNew: wanted.length, proposedNew: proposed.length, foundNew: found, falseAlarms: proposed.length - used.size, severityOk,
    odometerExact: reading?.odometer == null ? null : result.odometer === reading.odometer,
    fuelExact: reading?.fuel_eighths == null ? null : result.fuelEighths === reading.fuel_eighths,
  };
}

export type Totals = { recall: number | null; precision: number | null; severity: number | null; odometerExact: number | null; fuelExact: number | null; pairs: number };
export function aggregateScores(scores: PairScore[]): Totals {
  const sum = (f: (s: PairScore) => number) => scores.reduce((a, s) => a + f(s), 0);
  const ratio = (a: number, b: number) => (b === 0 ? null : a / b);
  const flag = (f: (s: PairScore) => boolean | null) => {
    const list = scores.map(f).filter((v): v is boolean => v !== null);
    return ratio(list.filter(Boolean).length, list.length);
  };
  return {
    recall: ratio(sum((s) => s.foundNew), sum((s) => s.expectedNew)),
    precision: ratio(sum((s) => s.foundNew), sum((s) => s.proposedNew)),
    severity: ratio(sum((s) => s.severityOk), sum((s) => s.foundNew)),
    odometerExact: flag((s) => s.odometerExact),
    fuelExact: flag((s) => s.fuelExact),
    pairs: scores.length,
  };
}

/** Tarifs publics (USD par million de jetons) des modèles stables connus : à VÉRIFIER sur la page de tarifs de Google avant de s'y fier. */
export const MODEL_PRICING_USD_PER_M: Record<string, { input: number; output: number }> = {
  'gemini-2.5-flash-lite': { input: 0.1, output: 0.4 },
  'gemini-2.5-flash': { input: 0.3, output: 2.5 },
  'gemini-2.5-pro': { input: 1.25, output: 10 },
};
export function costUsd(model: string, usage: { inputTokens: number; outputTokens: number }, pricing = MODEL_PRICING_USD_PER_M): number | null {
  const p = pricing[model];
  return p ? (usage.inputTokens * p.input + usage.outputTokens * p.output) / 1_000_000 : null;
}

/** Un modèle est « stable » s'il n'est ni un alias mouvant (latest), ni une préversion, ni expérimental, ni un modèle spécialisé. */
export function isStableModelName(name: string): boolean {
  const n = name.replace(/^models\//, '');
  return /^gemini-\d+(\.\d+)?-(flash-lite|flash|pro)(-\d{3})?$/.test(n) && !/(latest|preview|exp|thinking|tts|image|live|audio)/.test(n);
}
