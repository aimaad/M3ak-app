// M3ak — évaluation de l'inspection sur le jeu de référence (anti-régression).
//
//   npm run eval:inspection -- --list-models                 liste les modèles STABLES disponibles pour votre clé
//   npm run eval:inspection -- --models gemini-2.5-flash,gemini-2.5-pro
//   npm run eval:inspection -- --models <modèle> --update-baseline   (seulement si les seuils sont atteints)
//   npm run eval:inspection -- --models <modèle> --save-to-db        enregistre le résultat en base (la console d'administration l'affiche à côté du modèle)
//        variables : SUPABASE_URL et SUPABASE_SERVICE_ROLE_KEY (clé de service, jamais dans le code ni dans l'app). Jamais avec la fausse IA.
//
// Clé : variable d'environnement GEMINI_API_KEY (ou fichier .env.local à la racine, non versionné). Jamais dans le code.
// Jeu de référence : supabase/tests/inspection-golden/P01…P15 (voir CONSIGNES.md). Sans clé : INSPECTION_EVAL_FAKE=1 fait tourner
// toute la chaîne avec une fausse IA (pour vérifier le script, pas pour mesurer quoi que ce soit).
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

import { callPinnedGemini, listGeminiModels } from '../supabase/functions/_shared/gemini-pinned.ts';
import {
  aggregateScores, costUsd, FACES, INSPECT_SCHEMA, inspectPrompt, isStableModelName, PROMPT_VERSION, sanitizeInspection, scorePair, WHEELS, INTERIOR_SHOTS,
} from '../supabase/functions/_shared/inspection-v2.ts';

const ROOT = resolve(import.meta.dirname, '..');
const GOLDEN = join(ROOT, 'supabase/tests/inspection-golden');
const FAKE = process.env.INSPECTION_EVAL_FAKE === '1';

function loadEnvFile() {
  const file = join(ROOT, '.env.local');
  if (!existsSync(file)) return;
  for (const line of readFileSync(file, 'utf8').split('\n')) {
    const match = /^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/.exec(line);
    if (match && !(match[1] in process.env)) process.env[match[1]] = match[2].replace(/^["']|["']$/g, '');
  }
}
loadEnvFile();

const args = process.argv.slice(2);
const flag = (name) => args.includes(`--${name}`);
const value = (name) => { const i = args.indexOf(`--${name}`); return i >= 0 ? args[i + 1] : null; };
const apiKey = process.env.GEMINI_API_KEY ?? '';

if (flag('list-models')) {
  if (!apiKey) { console.error('GEMINI_API_KEY manquante (variable d\'environnement ou .env.local).'); process.exit(2); }
  const stable = (await listGeminiModels(apiKey)).filter(isStableModelName).sort();
  console.log('Modèles stables (ni « latest », ni préversion, ni expérimental) :\n' + stable.map((m) => `  ${m}`).join('\n'));
  process.exit(0);
}

if (!apiKey && !FAKE) { console.error('GEMINI_API_KEY manquante. Ajoutez-la dans .env.local (non versionné) ou en variable d\'environnement.'); process.exit(2); }
const models = (value('models') ?? process.env.INSPECT_MODEL ?? '').split(',').map((m) => m.trim()).filter(Boolean);
if (models.length === 0 && !FAKE) { console.error('Indiquez au moins un modèle : --models gemini-2.5-flash,gemini-2.5-pro'); process.exit(2); }
if (FAKE && models.length === 0) models.push('fake-model');
for (const model of models) if (!FAKE && !isStableModelName(model)) { console.error(`« ${model} » n'est pas un modèle stable (alias « latest », préversion ou expérimental refusés).`); process.exit(2); }

// ------------------------------------------------------------------ lecture du jeu de référence
const jpgs = (dir) => (existsSync(dir) ? readdirSync(dir).filter((f) => /\.jpe?g$/i.test(f)).sort() : []);
function loadPairs() {
  const only = value('pairs')?.split(',');
  return readdirSync(GOLDEN)
    .filter((d) => /^P\d+/i.test(d) && statSync(join(GOLDEN, d)).isDirectory() && (!only || only.some((o) => d.startsWith(o))))
    .sort()
    .map((id) => ({ id, dir: join(GOLDEN, id), expected: JSON.parse(readFileSync(join(GOLDEN, id, 'expected.json'), 'utf8')) }));
}

/** Même sélection que `inspect-vehicle` : 2 photos par face, 1 par roue, les 4 photos d'intérieur, les gros plans. */
function selectPhotos(dir) {
  const files = jpgs(dir);
  const pick = (re, count) => files.filter((f) => re.test(f)).slice(0, count);
  return [
    ...FACES.flatMap((face) => pick(new RegExp(`^${face}-\\d`), 2)),
    ...WHEELS.flatMap((wheel) => pick(new RegExp(`^${wheel}`), 1)),
    ...INTERIOR_SHOTS.flatMap((shot) => pick(new RegExp(`^${shot}`), 1)),
    ...pick(/^gros_plan/, 20),
  ];
}

function buildParts(pair) {
  const parts = [];
  const refs = new Set();
  const retour = selectPhotos(join(pair.dir, 'retour'));
  retour.forEach((file, i) => {
    const ref = `P${i + 1}`;
    refs.add(ref);
    parts.push({ text: `[${ref}] ${file.replace(/\.jpe?g$/i, '')}` });
    parts.push({ inlineData: { mimeType: 'image/jpeg', data: readFileSync(join(pair.dir, 'retour', file)).toString('base64') } });
  });
  selectPhotos(join(pair.dir, 'depart')).slice(0, 14).forEach((file, i) => {
    parts.push({ text: `[DÉPART D${i + 1}] ${file.replace(/\.jpe?g$/i, '')}` });
    parts.push({ inlineData: { mimeType: 'image/jpeg', data: readFileSync(join(pair.dir, 'depart', file)).toString('base64') } });
  });
  parts.push({ text: 'Voici les photos. Réponds au JSON demandé.' });
  return { parts, refs };
}

// ------------------------------------------------------------------ appel (réel ou faux)
async function analyse(model, pair) {
  const started = Date.now();
  if (FAKE) {
    // Fausse IA : retrouve les dommages attendus sauf un sur deux (pour voir un rappel < 100 %), lit bien les compteurs.
    const wanted = pair.expected.damages.filter((d) => d.new);
    const raw = {
      plate_read: pair.expected.plate ?? null, odometer: pair.expected.retour?.odometer ?? null, fuel_eighths: pair.expected.retour?.fuel_eighths ?? null,
      warning_lights: [], quality: { conditions_difficiles: false, reason: null },
      findings: wanted.filter((_, i) => i % 2 === 0).map((d) => ({ zone: d.zone, type: d.type, severity: d.severity, confidence: 0.9, photo_ref: 'P1', bbox: null, match: 'new' })),
    };
    return { raw, usage: { inputTokens: 30000, outputTokens: 400 }, ms: Date.now() - started, refs: new Set(['P1']) };
  }
  const { parts, refs } = buildParts(pair);
  const { json, usage } = await callPinnedGemini(apiKey, model, inspectPrompt('retour', []), parts, INSPECT_SCHEMA, 120_000);
  return { raw: json, usage, ms: Date.now() - started, refs };
}

// ------------------------------------------------------------------ boucle principale
const thresholds = existsSync(join(GOLDEN, 'thresholds.json')) ? JSON.parse(readFileSync(join(GOLDEN, 'thresholds.json'), 'utf8')) : { recall: 0.9, odometerExact: 0.95 };
const baselineFile = join(GOLDEN, 'baseline.json');
const baseline = existsSync(baselineFile) ? JSON.parse(readFileSync(baselineFile, 'utf8')) : null;
const pct = (v) => (v === null || v === undefined ? '—' : `${(v * 100).toFixed(1)} %`);
const pairs = loadPairs();
if (pairs.length === 0) { console.error('Aucune paire trouvée dans supabase/tests/inspection-golden (voir CONSIGNES.md).'); process.exit(2); }

let failed = false;
const summaries = [];
for (const model of models) {
  console.log(`\n=== ${model} · prompt ${PROMPT_VERSION} · ${pairs.length} paires ===`);
  const scores = [];
  const rows = [];
  let tokensIn = 0, tokensOut = 0, totalMs = 0, totalCost = 0, costKnown = true;
  for (const pair of pairs) {
    try {
      const { raw, usage, ms, refs } = await analyse(model, pair);
      const result = sanitizeInspection(raw, refs, new Set());
      if (!result) throw new Error('réponse inexploitable');
      const score = scorePair(pair.expected, result, 'retour');
      scores.push(score);
      tokensIn += usage.inputTokens; tokensOut += usage.outputTokens; totalMs += ms;
      const c = costUsd(model, usage);
      if (c === null) costKnown = false; else totalCost += c;
      rows.push({ pair: pair.id, ...score, ms, usage, costUsd: c });
      console.log(`${pair.id}  trouvés ${score.foundNew}/${score.expectedNew}  fausses alertes ${score.falseAlarms}  km ${score.odometerExact === null ? '—' : score.odometerExact ? 'ok' : 'FAUX'}  carburant ${score.fuelExact === null ? '—' : score.fuelExact ? 'ok' : 'FAUX'}  ${(ms / 1000).toFixed(1)} s`);
    } catch (error) {
      console.log(`${pair.id}  ÉCHEC : ${error instanceof Error ? error.message : error}`);
      rows.push({ pair: pair.id, error: String(error instanceof Error ? error.message : error) });
    }
  }
  const totals = aggregateScores(scores);
  const n = Math.max(1, scores.length);
  const summary = { model, pairs: pairs.length, promptVersion: PROMPT_VERSION, date: new Date().toISOString(), fake: FAKE, totals, avgSeconds: totalMs / n / 1000, avgInputTokens: tokensIn / n, avgOutputTokens: tokensOut / n, avgCostUsd: costKnown ? totalCost / n : null, rows };
  summaries.push(summary);
  console.log(`\nRappel ${pct(totals.recall)} · Précision ${pct(totals.precision)} · Gravité juste ${pct(totals.severity)} · Km exact ${pct(totals.odometerExact)} · Carburant exact ${pct(totals.fuelExact)}`);
  console.log(`Temps moyen ${summary.avgSeconds.toFixed(1)} s · jetons ${Math.round(summary.avgInputTokens)} entrée / ${Math.round(summary.avgOutputTokens)} sortie · coût moyen d'une analyse ${summary.avgCostUsd === null ? 'inconnu (modèle sans tarif connu)' : `${summary.avgCostUsd.toFixed(4)} USD`}`);

  const problems = [];
  if (totals.recall !== null && thresholds.recall != null && totals.recall < thresholds.recall) problems.push(`rappel ${pct(totals.recall)} < seuil ${pct(thresholds.recall)}`);
  if (totals.odometerExact !== null && thresholds.odometerExact != null && totals.odometerExact < thresholds.odometerExact) problems.push(`km exact ${pct(totals.odometerExact)} < seuil ${pct(thresholds.odometerExact)}`);
  if (baseline && !FAKE) for (const key of ['recall', 'precision', 'odometerExact', 'fuelExact']) if (totals[key] !== null && baseline[key] != null && totals[key] < baseline[key] - 0.02) problems.push(`RÉGRESSION ${key} : ${pct(totals[key])} < référence ${pct(baseline[key])}`);
  if (problems.length) { failed = true; console.log('REFUSÉ :\n  - ' + problems.join('\n  - ')); } else console.log('Seuils atteints.');
  if (flag('update-baseline') && !problems.length && !FAKE) writeFileSync(baselineFile, JSON.stringify({ model, promptVersion: PROMPT_VERSION, date: summary.date, ...totals }, null, 2) + '\n');
}

if (flag('save-to-db')) {
  const url = process.env.SUPABASE_URL; const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (FAKE) { console.error('--save-to-db est refusé avec la fausse IA (INSPECTION_EVAL_FAKE=1) : ces résultats ne mesurent rien.'); process.exit(2); }
  if (!url || !serviceKey) { console.error('--save-to-db : SUPABASE_URL et SUPABASE_SERVICE_ROLE_KEY sont nécessaires.'); process.exit(2); }
  for (const s of summaries) {
    const t = s.totals;
    const response = await fetch(`${url.replace(/\/$/, '')}/rest/v1/rpc/record_ai_evaluation`, {
      method: 'POST', headers: { 'content-type': 'application/json', apikey: serviceKey, authorization: `Bearer ${serviceKey}` },
      body: JSON.stringify({ p_model: s.model, p_prompt_version: s.promptVersion, p_pairs: s.pairs, p_recall: t.recall, p_precision: t.precision, p_severity: t.severity, p_odometer_exact: t.odometerExact, p_fuel_exact: t.fuelExact, p_avg_seconds: s.avgSeconds, p_avg_cost_usd: s.avgCostUsd }),
    });
    console.log(response.ok ? `Résultat de ${s.model} enregistré en base.` : `Échec de l'enregistrement de ${s.model} : HTTP ${response.status} ${(await response.text()).slice(0, 160)}`);
    if (!response.ok) failed = true;
  }
}

mkdirSync(join(GOLDEN, 'results'), { recursive: true });
for (const s of summaries) writeFileSync(join(GOLDEN, 'results', `${s.date.slice(0, 10)}-${s.model}${FAKE ? '-fake' : ''}.json`), JSON.stringify(s, null, 2) + '\n');
process.exit(failed ? 1 : 0);
