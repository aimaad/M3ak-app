// Garde-fou : chaque adresse écrite dans le code (router.push / replace / navigate, pathname, Redirect, Link) correspond à un VRAI écran de l'application.
// Une faute de frappe ou un écran supprimé donnerait sinon un écran « introuvable » seulement une fois sur le téléphone.
declare const __dirname: string;
declare function require(name: string): any;
const fs = require('node:fs');
const path = require('node:path');

const SRC = path.resolve(__dirname, '../..');
const APP = path.join(SRC, 'app');

const walk = (dir: string): string[] =>
  fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry: { name: string; isDirectory(): boolean }) => {
    const full = path.join(dir, entry.name);
    return entry.isDirectory() ? (entry.name === '__tests__' ? [] : walk(full)) : [full];
  });

/** Adresses des écrans : « (tabs)/locations/[id]/depart.tsx » → « /locations/[id]/depart » ; les groupes « (…) » et « index » disparaissent. */
export function routePatterns(files: string[]): string[] {
  const patterns = new Set<string>();
  for (const file of files) {
    if (!/\.tsx$/.test(file) || /_layout\.tsx$/.test(file) || /\+/.test(file)) continue;
    const relative = path.relative(APP, file).replace(/\\/g, '/').replace(/\.tsx$/, '');
    const segments = relative.split('/').filter((part: string) => !/^\(.*\)$/.test(part) && part !== 'index');
    patterns.add('/' + segments.join('/'));
  }
  return [...patterns];
}

export function matchesRoute(target: string, patterns: string[]): boolean {
  const clean = target.split('?')[0].replace(/\/$/, '') || '/';
  const parts = clean.split('/');
  return patterns.some((pattern) => {
    const route = pattern.split('/');
    if (route.length !== parts.length) return false;
    return route.every((segment, i) => (/^\[.*\]$/.test(segment) ? parts[i].length > 0 : segment === parts[i]));
  });
}

/** Adresses littérales du code : pathname: '/…', router.xxx('/…'), href="/…", avec « ${…} » comptés comme un identifiant. */
export function extractTargets(source: string): string[] {
  const found: string[] = [];
  const add = (raw: string) => found.push(raw.replace(/\$\{[^}]*\}/g, 'X'));
  for (const m of source.matchAll(/pathname:\s*(['"`])(\/[^'"`]*)\1/g)) add(m[2]);
  for (const m of source.matchAll(/router\.(?:push|replace|navigate|dismissTo)\(\s*(['"`])(\/[^'"`]*)\1/g)) add(m[2]);
  for (const m of source.matchAll(/(?:href|redirect)=(?:\{\s*)?(['"`])(\/[^'"`]*)\1/g)) add(m[2]);
  return found;
}

describe('adresses d\'écrans écrites dans le code', () => {
  const patterns = routePatterns(walk(APP));
  const sources = walk(SRC).filter((file: string) => /\.(ts|tsx)$/.test(file) && !/__tests__|\.test\./.test(file));

  it('connaît bien les écrans de l\'application', () => {
    for (const known of ['/flotte', '/flotte/[id]', '/locations/[id]/inspection-analyse', '/retour/[id]/etat', '/depart/[id]/etat', '/inspection/tour', '/login']) expect(patterns).toContain(known);
  });

  it('chaque adresse du code mène à un écran qui existe', () => {
    const broken: string[] = [];
    for (const file of sources) {
      for (const target of extractTargets(fs.readFileSync(file, 'utf8'))) {
        if (!matchesRoute(target, patterns)) broken.push(`${path.relative(SRC, file).replace(/\\/g, '/')} → ${target}`);
      }
    }
    expect(broken).toEqual([]);
  });

  it('le détecteur reconnaît les adresses valides et refuse les fautes', () => {
    expect(matchesRoute('/flotte/X/modifier', patterns)).toBe(true);
    expect(matchesRoute('/locations/calendrier', patterns)).toBe(true);
    expect(matchesRoute('/flotte/X/inspectionn', patterns)).toBe(false);
    expect(matchesRoute('/nimporte-quoi', patterns)).toBe(false);
  });
});
