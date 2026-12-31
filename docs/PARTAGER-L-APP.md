# Partager BIBIP avec des clients (sans Expo Go, sans compte Apple/Samsung)

## Android : fichier APK (EAS Build)
1. Créer un compte gratuit sur https://expo.dev (jamais de mot de passe dans le chat).
2. Sur expo.dev → le projet **m3ak** → *Environment variables* → créer, pour l'environnement **preview** :
   `EXPO_PUBLIC_SUPABASE_URL` et `EXPO_PUBLIC_SUPABASE_ANON_KEY` (mêmes valeurs que dans ton `.env`). Ne jamais mettre la clé `service_role`.
3. Dans le dossier du projet, sur ton PC :
   ```
   npx eas-cli login
   npx eas-cli build -p android --profile preview
   ```
   (laisser EAS créer la clé de signature Android quand il le propose). Compter 15 à 30 min.
4. À la fin, EAS donne un lien de téléchargement du `.apk` : l'envoyer par WhatsApp. Le client l'ouvre, autorise « installer depuis cette source », et l'app s'installe.

## iPhone : version web installable
1. Sur ton PC, avec ton `.env` rempli : `npm run build:web` → crée le dossier `dist`.
2. Aller sur https://app.netlify.com/drop (compte gratuit) et glisser le dossier `dist`. Netlify donne un lien `https://….netlify.app`.
3. Le client ouvre le lien **dans Safari** → bouton Partager → **Sur l'écran d'accueil**. L'icône BIBIP apparaît.
4. Pour une mise à jour : refaire 1 et 2 (même site → « Deploys » → glisser le nouveau dossier).

Limites de la version web : notifications push et mode hors ligne moins fiables que l'app native ; la caméra utilise le moteur simplifié.
