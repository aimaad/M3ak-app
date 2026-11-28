// M3ak — import du barème de référence BIBIP (réservé à BIBIP, JAMAIS depuis l'app).
//
//   npm run import:reference-prices -- fichier.csv            vérifie puis importe
//   npm run import:reference-prices -- fichier.csv --check    vérifie seulement (rien n'est envoyé)
//
// Clé de service : variables SUPABASE_URL et SUPABASE_SERVICE_ROLE_KEY (ou fichier .env.local à la racine, non versionné). Sans elle, la commande refuse.
// Format : ville,categorie,zone,type,gravite,reparation,prix_bas,prix_median,prix_haut,nb_devis,date[,source,confiance]
//   source (facultative) : devis_garages | reparations_reelles | recherche_web ; confiance (facultative) : haute | moyenne | basse (défauts : devis_garages, haute)
//   ex. Casablanca,SUV,portiere,rayure,profonde,peinture_element,900,1100,1400,4,2026-12-05
// Le fichier est refusé EN ENTIER à la moindre erreur ; chaque ligne fautive est listée. La base refait les mêmes contrôles.
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { toServerRows, validateReferenceCsv } from '../supabase/functions/_shared/reference-prices.ts';

const ROOT = resolve(import.meta.dirname, '..');
const args = process.argv.slice(2);
const file = args.find((a) => !a.startsWith('--'));
const checkOnly = args.includes('--check');

function loadEnvFile() {
  const path = resolve(ROOT, '.env.local');
  if (!existsSync(path)) return;
  for (const line of readFileSync(path, 'utf8').split(/\r?\n/)) {
    const m = /^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/.exec(line);
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^["']|["']$/g, '');
  }
}

if (!file) {
  console.error('Usage : npm run import:reference-prices -- fichier.csv [--check]');
  process.exit(2);
}
if (!existsSync(file)) { console.error(`Fichier introuvable : ${file}`); process.exit(2); }

const result = validateReferenceCsv(readFileSync(file, 'utf8'));
if (!result.ok) {
  console.error(`Fichier REFUSÉ : ${result.errors.length} erreur(s). Rien n'a été importé.`);
  for (const e of result.errors) console.error(`  - ${e}`);
  process.exit(1);
}
console.log(`${result.rows.length} ligne(s) valides.`);
const bySource = {}; const byConfidence = {}; const byCategory = {}; const byCity = {};
for (const row of result.rows) {
  bySource[row.source] = (bySource[row.source] ?? 0) + 1; byConfidence[row.confidence] = (byConfidence[row.confidence] ?? 0) + 1;
  byCategory[row.category] = (byCategory[row.category] ?? 0) + 1; byCity[row.city ?? '(national)'] = (byCity[row.city ?? '(national)'] ?? 0) + 1;
}
const show = (o) => Object.entries(o).map(([k, n]) => `${k} : ${n}`).join(' · ');
console.log(`  sources : ${show(bySource)}\n  confiance : ${show(byConfidence)}\n  catégories : ${show(byCategory)}\n  villes : ${show(byCity)}`);
if (byConfidence.basse) console.log(`  → ${byConfidence.basse} ligne(s) à confiance BASSE : affichées « estimation à vérifier » et jamais reprises par « Partir du barème de référence ».`);

if (checkOnly) { console.log('Vérification seulement : rien n\'a été envoyé.'); process.exit(0); }

loadEnvFile();
const url = process.env.SUPABASE_URL;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !key) {
  console.error('Clé de service absente : définissez SUPABASE_URL et SUPABASE_SERVICE_ROLE_KEY (jamais dans l\'app). Rien n\'a été importé.');
  process.exit(1);
}

const response = await fetch(`${url.replace(/\/$/, '')}/rest/v1/rpc/import_reference_prices`, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json', apikey: key, Authorization: `Bearer ${key}` },
  body: JSON.stringify({ p_rows: toServerRows(result.rows) }),
});
const body = await response.text();
if (!response.ok) {
  console.error(`Import REFUSÉ par la base (${response.status}). Rien n'a été importé.`);
  try { console.error(JSON.parse(body).message ?? body); } catch { console.error(body); }
  process.exit(1);
}
console.log(`Import terminé : ${body}`);
