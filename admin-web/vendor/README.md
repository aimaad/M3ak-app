# Code tiers de la console admin (copié, jamais chargé depuis un CDN)

| Fichier | Origine | Empreinte SHA-256 |
|---|---|---|
| `supabase-js-2.45.4.esm.js` | `@supabase/supabase-js` 2.45.4 (licence MIT), assemblé avec esbuild en un seul fichier ESM minifié | `62e6b82bb05608fd25ae328aadb7b14af0384698f5acd945ae1d998dabca4695` |

La console n'importe plus rien depuis internet : la politique de sécurité (CSP) de `index.html` n'autorise que `'self'` pour les scripts. Un test
(`__tests__/console.test.js`) vérifie que l'empreinte ci-dessus est celle du fichier : toute modification du fichier fait échouer le test.

## Mettre à jour supabase-js
1. Dans un dossier vide hors du dépôt : `npm init -y && npm install @supabase/supabase-js@<version> esbuild`.
2. Fichier `entry.mjs` : `export { createClient } from '@supabase/supabase-js';`
3. `./node_modules/.bin/esbuild entry.mjs --bundle --format=esm --platform=browser --target=es2020 --minify --legal-comments=none --outfile=<dépôt>/admin-web/vendor/supabase-js-<version>.esm.js`
4. Mettre à jour l'import dans `app.js`, le tableau ci-dessus et la constante d'empreinte du test, puis tester la console.
