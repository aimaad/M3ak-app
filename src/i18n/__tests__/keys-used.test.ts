// Toute clé de traduction écrite en dur dans le code (« t('retour.rules.title') ») doit exister en français ET en arabe.
// (Une clé mal rangée dans le fichier de langue s'affiche sinon comme un texte technique à l'écran.)
import ar from '../locales/ar.json';
import fr from '../locales/fr.json';

declare const __dirname: string;
declare function require(name: string): any;
const nodeRequire = require;
const fs = nodeRequire('fs');
const path = nodeRequire('path');

const SRC: string = path.resolve(__dirname, '../..');

function sources(dir: string, out: string[] = []): string[] {
  for (const name of fs.readdirSync(dir) as string[]) {
    const full = path.join(dir, name);
    if (fs.statSync(full).isDirectory()) {
      if (name !== '__tests__' && name !== 'node_modules') sources(full, out);
    } else if (/\.(ts|tsx)$/.test(name) && !/\.test\./.test(name)) out.push(full);
  }
  return out;
}

function has(tree: unknown, key: string): boolean {
  let node = tree as Record<string, unknown> | undefined;
  for (const part of key.split('.')) {
    if (node && typeof node === 'object' && part in node) node = node[part] as Record<string, unknown>;
    else if (node && typeof node === 'object' && (`${part}_one` in node || `${part}_other` in node)) return true;
    else return false;
  }
  return true;
}

describe('clés de traduction utilisées dans le code', () => {
  const used = new Map<string, string>();
  for (const file of sources(SRC)) {
    const text = fs.readFileSync(file, 'utf8');
    for (const match of text.matchAll(/\bt\(\s*['"]([a-zA-Z][a-zA-Z0-9_]*(?:\.[a-zA-Z0-9_]+)+)['"]/g)) if (!used.has(match[1])) used.set(match[1], path.relative(SRC, file));
  }

  it('trouve des centaines de clés (le test regarde bien le code)', () => {
    expect(used.size).toBeGreaterThan(300);
  });

  it.each([['français', fr], ['arabe', ar]] as const)('toutes existent en %s', (_name, locale) => {
    const missing = [...used].filter(([key]) => !has(locale, key)).map(([key, file]) => `${key} (${file})`);
    expect(missing).toEqual([]);
  });
});
