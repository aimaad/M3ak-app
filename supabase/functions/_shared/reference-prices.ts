// Barème de référence BIBIP : format du fichier CSV et validation. Module pur (aucun réseau), partagé par la commande d'import
// (`npm run import:reference-prices`) et les tests. La base refait les MÊMES contrôles (fonction import_reference_prices) : on ne s'y fie pas à ce script seul.

export const REFERENCE_HEADER = ['ville', 'categorie', 'zone', 'type', 'gravite', 'reparation', 'prix_bas', 'prix_median', 'prix_haut', 'nb_devis', 'date'] as const;
/** Colonnes facultatives en fin de fichier : d'où vient le prix, et à quel point il est fiable. Absentes : « devis_garages » et « haute ». */
export const OPTIONAL_COLUMNS = ['source', 'confiance'] as const;
export const SOURCES = ['devis_garages', 'reparations_reelles', 'recherche_web'] as const;
export const CONFIDENCES = ['haute', 'moyenne', 'basse'] as const;

export const CATEGORIES = ['economique', 'compacte', 'berline', 'suv', 'utilitaire', 'minibus', 'luxe'] as const;
export const ZONE_GROUPS = ['portiere', 'pare_chocs', 'capot', 'jante', 'retroviseur', 'pare_brise', 'siege'] as const;
export const DAMAGE_TYPES = ['rayure', 'bosse', 'eclat', 'fissure', 'jante_frottee', 'tache', 'brulure', 'piece_manquante'] as const;
export const SEVERITIES = ['leger', 'modere', 'grave'] as const;
export const REPAIR_TYPES = [
  'polish', 'debosselage', 'debosselage_peinture', 'peinture_element', 'peinture_pare_chocs', 'remplacement_piece', 'remplacement_coque',
  'remplacement_retroviseur', 'renovation_jante', 'reparation_impact', 'nettoyage', 'reparation_siege',
] as const;

const strip = (v: string): string => v.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '');
const lookup = (table: Record<string, string>) => (value: string): string | null => table[strip(value)] ?? null;

const category = lookup(Object.fromEntries(CATEGORIES.map((c) => [strip(c), c])));
const zone = lookup({ portiere: 'portiere', aile: 'portiere', parechocs: 'pare_chocs', capot: 'capot', coffre: 'capot', jante: 'jante', retroviseur: 'retroviseur', parebrise: 'pare_brise', siege: 'siege' });
const damageType = lookup(Object.fromEntries(DAMAGE_TYPES.map((c) => [strip(c), c])));
const severity = lookup({ legere: 'leger', leger: 'leger', moyenne: 'modere', modere: 'modere', profonde: 'grave', grave: 'grave' });
const repair = lookup(Object.fromEntries(REPAIR_TYPES.map((c) => [strip(c), c])));

export type ReferenceRow = {
  city: string | null; category: string; zone: string; type: string; severity: string; repair: string;
  low: number; median: number; high: number; samples: number; date: string; source: string; confidence: string;
};

/** Découpe le CSV (virgule ou point-virgule, guillemets simples) ; ignore les lignes vides. Les numéros de ligne sont ceux du FICHIER (en-tête = ligne 1). */
export function parseCsv(text: string): { line: number; cells: string[] }[] {
  const lines = text.replace(/^﻿/, '').split(/\r?\n/);
  const first = lines.find((l) => l.trim() !== '') ?? '';
  const sep = first.split(';').length > first.split(',').length ? ';' : ',';
  const out: { line: number; cells: string[] }[] = [];
  lines.forEach((raw, i) => {
    if (raw.trim() === '') return;
    const cells: string[] = [];
    let cur = '';
    let quoted = false;
    for (let k = 0; k < raw.length; k++) {
      const ch = raw[k];
      if (ch === '"') { if (quoted && raw[k + 1] === '"') { cur += '"'; k++; } else quoted = !quoted; }
      else if (ch === sep && !quoted) { cells.push(cur.trim()); cur = ''; }
      else cur += ch;
    }
    cells.push(cur.trim());
    out.push({ line: i + 1, cells });
  });
  return out;
}

export type ValidationResult = { ok: true; rows: ReferenceRow[] } | { ok: false; errors: string[] };

/** Valide TOUT le fichier : à la moindre erreur, rien n'est accepté et chaque ligne fautive est citée (numéro de ligne du fichier). */
export function validateReferenceCsv(text: string, today: Date = new Date()): ValidationResult {
  const parsed = parseCsv(text);
  if (parsed.length === 0) return { ok: false, errors: ['fichier vide'] };
  const header = parsed[0].cells.map((c) => strip(c));
  const expected = REFERENCE_HEADER.map((c) => strip(c));
  const optional = OPTIONAL_COLUMNS.map((c) => strip(c));
  // 11 colonnes obligatoires, éventuellement suivies de « source » et « confiance » (ensemble, ou l'une des deux dans cet ordre).
  const base = header.slice(0, expected.length);
  const extra = header.slice(expected.length);
  if (base.length !== expected.length || base.some((c, i) => c !== expected[i]) || extra.length > optional.length || extra.some((c, i) => c !== optional[i])) {
    return { ok: false, errors: [`ligne 1 : en-têtes attendus « ${REFERENCE_HEADER.join(',')} » (puis, facultatif : ${OPTIONAL_COLUMNS.join(',')})`] };
  }
  const columns = header.length;
  const errors: string[] = [];
  const rows: ReferenceRow[] = [];
  const seen = new Map<string, number>();
  const todayIso = today.toISOString().slice(0, 10);
  for (const { line, cells } of parsed.slice(1)) {
    const fail = (message: string) => errors.push(`ligne ${line} : ${message}`);
    if (cells.length !== columns) { fail(`${cells.length} colonnes au lieu de ${columns}`); continue; }
    const [cityRaw, catRaw, zoneRaw, typeRaw, sevRaw, repRaw, lowRaw, medRaw, highRaw, countRaw, dateRaw, sourceRaw = '', confRaw = ''] = cells;
    const source = sourceRaw.trim() === '' ? 'devis_garages' : (SOURCES as readonly string[]).find((x) => strip(x) === strip(sourceRaw)) ?? null;
    const confidence = confRaw.trim() === '' ? 'haute' : (CONFIDENCES as readonly string[]).find((x) => strip(x) === strip(confRaw)) ?? null;
    if (!source) fail(`source inconnue « ${sourceRaw} » (attendu : ${SOURCES.join(', ')})`);
    if (!confidence) fail(`confiance inconnue « ${confRaw} » (attendu : ${CONFIDENCES.join(', ')})`);
    const cat = category(catRaw); const z = zone(zoneRaw); const t = damageType(typeRaw); const s = severity(sevRaw); const r = repair(repRaw);
    if (!cat) fail(`catégorie inconnue « ${catRaw} » (attendu : ${CATEGORIES.join(', ')})`);
    if (!z) fail(`zone inconnue « ${zoneRaw} » (attendu : ${ZONE_GROUPS.join(', ')})`);
    if (!t) fail(`type de dommage inconnu « ${typeRaw} » (attendu : ${DAMAGE_TYPES.join(', ')})`);
    if (!s) fail(`gravité inconnue « ${sevRaw} » (attendu : legere, moyenne, profonde)`);
    if (!r) fail(`type de réparation inconnu « ${repRaw} » (attendu : ${REPAIR_TYPES.join(', ')})`);
    const num = (v: string) => (v.trim() !== '' && Number.isFinite(Number(v.replace(',', '.'))) ? Number(v.replace(',', '.')) : NaN);
    const low = num(lowRaw); const med = num(medRaw); const high = num(highRaw);
    if (![low, med, high].every((n) => Number.isFinite(n) && n > 0)) fail('les trois prix (prix_bas, prix_median, prix_haut) doivent être des nombres positifs');
    else if (!(low <= med && med <= high)) fail(`il faut prix_bas ≤ prix_median ≤ prix_haut (${low} ≤ ${med} ≤ ${high})`);
    const samples = Number(countRaw);
    if (!Number.isInteger(samples) || samples <= 0) fail('nb_devis doit être un entier positif');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dateRaw) || Number.isNaN(new Date(`${dateRaw}T00:00:00Z`).getTime())) fail('date invalide (attendu AAAA-MM-JJ)');
    else if (dateRaw > todayIso) fail('la date ne peut pas être dans le futur');
    if (cat && z && t && s && r && [low, med, high].every((n) => Number.isFinite(n) && n > 0) && low <= med && med <= high && Number.isInteger(samples) && samples > 0 && /^\d{4}-\d{2}-\d{2}$/.test(dateRaw) && source && confidence) {
      const key = [strip(cityRaw), cat, z, t, s, r].join('|');
      if (seen.has(key)) fail(`même cas que la ligne ${seen.get(key)} (ville, catégorie, zone, type, gravité et réparation identiques)`);
      else {
        seen.set(key, line);
        rows.push({ city: cityRaw.trim() || null, category: cat, zone: z, type: t, severity: s, repair: r, low, median: med, high, samples, date: dateRaw, source, confidence });
      }
    }
  }
  return errors.length > 0 ? { ok: false, errors } : { ok: true, rows };
}

/** Lignes au format attendu par la fonction serveur (les clés du fichier CSV). */
export function toServerRows(rows: ReferenceRow[]): Record<string, string | number>[] {
  return rows.map((r) => ({ ville: r.city ?? '', categorie: r.category, zone: r.zone, type: r.type, gravite: r.severity, reparation: r.repair, prix_bas: r.low, prix_median: r.median, prix_haut: r.high, nb_devis: r.samples, date: r.date, source: r.source, confiance: r.confidence }));
}

/** Les 10 cas à faire chiffrer, par catégorie (les cas 5, 8, 9 et 10 ont plusieurs lignes) : de quoi produire le fichier modèle. */
export const REFERENCE_CASES: { id: number; label: string; zone: string; type: string; severity: string; repair: string }[] = [
  { id: 1, label: 'Rayure légère sur une portière (polish)', zone: 'portiere', type: 'rayure', severity: 'legere', repair: 'polish' },
  { id: 2, label: 'Rayure profonde sur une portière (peinture de l\'élément)', zone: 'portiere', type: 'rayure', severity: 'profonde', repair: 'peinture_element' },
  { id: 3, label: 'Rayure sur un pare-chocs (peinture du pare-chocs)', zone: 'pare_chocs', type: 'rayure', severity: 'moyenne', repair: 'peinture_pare_chocs' },
  { id: 4, label: 'Petite bosse sans peinture (débosselage)', zone: 'portiere', type: 'bosse', severity: 'legere', repair: 'debosselage' },
  { id: 5, label: 'Bosse avec peinture (portière ou aile)', zone: 'portiere', type: 'bosse', severity: 'moyenne', repair: 'debosselage_peinture' },
  { id: 5, label: 'Bosse importante : avec peinture (portière ou aile)', zone: 'portiere', type: 'bosse', severity: 'profonde', repair: 'debosselage_peinture' },
  { id: 5, label: 'Bosse importante : élément à remplacer', zone: 'portiere', type: 'bosse', severity: 'profonde', repair: 'remplacement_piece' },
  { id: 6, label: 'Pare-chocs à remplacer', zone: 'pare_chocs', type: 'fissure', severity: 'profonde', repair: 'remplacement_piece' },
  { id: 7, label: 'Jante frottée (rénovation)', zone: 'jante', type: 'jante_frottee', severity: 'moyenne', repair: 'renovation_jante' },
  { id: 8, label: 'Rétroviseur cassé : coque à remplacer', zone: 'retroviseur', type: 'fissure', severity: 'moyenne', repair: 'remplacement_coque' },
  { id: 8, label: 'Rétroviseur cassé : rétroviseur complet', zone: 'retroviseur', type: 'fissure', severity: 'profonde', repair: 'remplacement_retroviseur' },
  { id: 9, label: 'Pare-brise : impact réparé', zone: 'pare_brise', type: 'eclat', severity: 'legere', repair: 'reparation_impact' },
  { id: 9, label: 'Pare-brise : remplacé', zone: 'pare_brise', type: 'fissure', severity: 'profonde', repair: 'remplacement_piece' },
  { id: 10, label: 'Siège : tache (nettoyage)', zone: 'siege', type: 'tache', severity: 'legere', repair: 'nettoyage' },
  { id: 10, label: 'Siège : brûlure (réparation)', zone: 'siege', type: 'brulure', severity: 'moyenne', repair: 'reparation_siege' },
];

/** Contenu du fichier modèle : en-têtes + les 15 lignes × Économique et SUV = 30 lignes, prix et nombre de devis à remplir. */
export function templateCsv(): string {
  const lines: string[] = [REFERENCE_HEADER.join(',')];
  for (const category of ['Économique', 'SUV']) {
    for (const c of REFERENCE_CASES) lines.push(['Casablanca', category, c.zone, c.type, c.severity, c.repair, '', '', '', '', ''].join(','));
  }
  return `${lines.join('\n')}\n`;
}
