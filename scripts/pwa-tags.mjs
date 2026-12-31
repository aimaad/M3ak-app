// Après « expo export -p web » : ajoute à chaque page le manifeste et les balises « Sur l'écran d'accueil » (iPhone/Android).
// (Un fichier +html.tsx ferait disparaître les scripts de l'application dans cette version d'Expo Router : on ajoute donc les balises ici.)
import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const TAGS = [
  '<meta name="theme-color" content="#202527"/>',
  '<meta name="apple-mobile-web-app-capable" content="yes"/>',
  '<meta name="mobile-web-app-capable" content="yes"/>',
  '<meta name="apple-mobile-web-app-title" content="BIBIP"/>',
  '<meta name="apple-mobile-web-app-status-bar-style" content="default"/>',
  '<link rel="manifest" href="/manifest.json"/>',
  '<link rel="apple-touch-icon" href="/icon-512.png"/>',
].join('');

function walk(dir) {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? walk(path) : path.endsWith('.html') ? [path] : [];
  });
}

let count = 0;
for (const file of walk(process.argv[2] ?? 'dist')) {
  const html = readFileSync(file, 'utf8');
  if (html.includes('rel="manifest"') || !html.includes('</head>')) continue;
  writeFileSync(file, html.replace('</head>', `${TAGS}</head>`));
  count += 1;
}
console.log(`Balises installables ajoutées à ${count} page(s).`);
