# Audit de sécurité M3ak — 2 décembre 2026

Audit du code du dépôt (application, base de données, fonctions serveur, console admin). **Ce que cet audit n'est pas** : ce n'est pas un test d'intrusion sur votre projet Supabase en ligne, ni un test de l'application sur téléphone. Les réglages du tableau de bord Supabase (mot de passe, e-mails, quotas) n'ont pas été vérifiés : voir la section « À vérifier chez vous ».

## Résumé

| Niveau | Nombre | État |
|---|---|---|
| Élevé | 1 | **Corrigé** (migration 0122) |
| Moyen | 5 | **5 corrigés** (dont le plafond d'appels IA) |
| Faible | 6 | recommandations |

Rien d'exploitable par un visiteur non connecté n'a été trouvé. Les deux failles trouvées concernent un **employé malveillant** de votre propre agence qui contourne l'application (appels directs à l'API).

## Failles corrigées

### 1. [ÉLEVÉ] Un employé pouvait fixer lui-même le prix d'une location — migration 0122
- **Constat prouvé** : `update rentals set prix_total = 1` réussissait pour un compte employé. Même chose pour `sous_total`, `prix_jour_applique`, `duree_jours`. L'application ne montre pas ces champs et bloque déjà la remise et les frais, mais la base ne bloquait pas les prix eux-mêmes.
- **Correction** : un employé ne peut plus changer ces colonnes, sauf par le recalcul du serveur (quand il modifie les dates). Le total des accessoires n'est plus modifiable en écriture directe.
- **Test** : `supabase/tests/rental-price-guard.test.sql` (12 vérifications).

### 2. [MOYEN] `end_rental_now` ignorait les filiales — migration 0121
- **Constat prouvé** : la fonction « retour avant la date prévue » (ajoutée il y a quelques jours, migration 0120) vérifiait seulement « membre de l'agence ». Un employé de la filiale Rabat pouvait raccourcir, donc baisser le prix, d'une location de Casablanca.
- **Correction** : même droit que partout ailleurs (`can_access_rental` : agence, abonnement actif, filiale). Test ajouté dans `end-rental-now.test.sql`, qui échoue sans la migration.

### 3. [FAIBLE] Android : sauvegarde automatique des données de l'application
- `allowBackup` était activé par défaut : les données de l'application (session, file des photos) pouvaient être extraites par sauvegarde. Désactivé dans `app.json`. Prend effet au **prochain build** de l'application. Permission caméra en double retirée.

## Les quatre points ouverts : corrigés le 3 décembre 2026

### 4. [MOYEN] Session non chiffrée sur le téléphone — corrigé
- La session de connexion est maintenant dans le coffre sécurisé du téléphone (`expo-secure-store` : Keychain iOS, Keystore Android), découpée en morceaux car le coffre limite la taille d'une valeur. Elle n'est plus copiée dans les sauvegardes ni vers un autre appareil.
- Migration automatique : une session déjà enregistrée en clair est déplacée dans le coffre à la première ouverture, puis effacée de l'ancien stockage. Sur le web (qui n'a pas de coffre), l'ancien stockage est conservé.
- **Il faut un nouveau build de l'application** (module natif ajouté). Expo Go l'inclut déjà.

### 5. [MOYEN] Liens de 7 jours — corrigé : 48 heures
- Le lien du contrat et celui du rapport de retour valent 48 heures (une seule constante côté serveur, `SHARE_LINK_SECONDS`) et les messages WhatsApp l'annoncent en français et en arabe. Un test vérifie la durée et les textes.
- Un lien déjà envoyé reste valable jusqu'à sa date d'expiration d'origine (7 jours) : il faut renvoyer un nouveau lien si on veut qu'il expire plus tôt.

### 6. [MOYEN] Console admin et CDN — corrigé
- `supabase-js` 2.45.4 est copié dans `admin-web/vendor/` (assemblé avec esbuild en un seul fichier). La console n'importe plus rien depuis internet ; la CSP n'autorise que `'self'` pour les scripts. Un test vérifie l'empreinte SHA-256 du fichier et l'absence de tout script extérieur. Procédure de mise à jour dans `admin-web/vendor/README.md`.
- Vérifié dans un navigateur : la console se charge sans aucune requête extérieure ni erreur.

### 7. [MOYEN → FAIBLE] Plafond d'appels IA — corrigé, réglable dans la console admin (migration 0123)
- Trois plafonds par agence sur 24 heures glissantes : contrôles de photos (800 par défaut), analyses d'inspection (60), essais du banc d'essai (40). Contrôlés par le serveur avant chaque appel à l'IA ; chaque appel est compté, réussi ou non.
- Atteint : les photos restent enregistrées mais ne sont plus contrôlées par l'IA (le départ n'est jamais bloqué), l'analyse complète est refusée avec un message clair, l'employé peut continuer en mode manuel.
- Console admin : section « Plafonds d'appels IA par jour » avec les valeurs par défaut de la plateforme, l'usage des dernières 24 h de chaque entreprise et un bouton « Modifier » pour fixer une valeur propre à une entreprise (vide = valeur par défaut). Valeurs de 1 à 100 000, jamais illimité. Seul un administrateur de la plateforme peut les changer (testé : un propriétaire d'agence ne peut pas relever son propre plafond).
- Le tableau de bord compte ces appels dans une colonne à part (« Appels IA inspection ») et non plus comme des « documents lus ».
- Si le compteur est illisible (migration non appliquée, panne), l'appel passe et l'incident est journalisé : la disponibilité de l'inspection prime.

## Recommandations (faibles)

- **Caution et acompte** : un employé peut encore écrire `caution_montant` et `acompte_paye` sur une location par appel direct. Décider si un employé peut modifier la caution après la création.
- **Politiques RLS « pour tous les rôles »** : toutes les politiques sont écrites pour le rôle `public` (donc aussi `anon`), mais chacune appelle une fonction qui renvoie « faux » sans connexion. Aucune fuite constatée. Par prudence, passer à `to authenticated` et retirer les droits de table de `anon`.
- **Messages d'erreur** : `send-invite` renvoie le message brut de la base ; les autres fonctions renvoient jusqu'à 200 caractères du message de Google (la clé API en est retirée). Remplacer par des codes courts.
- **CORS** : `Access-Control-Allow-Origin: *` sur les fonctions. Sans conséquence avec une authentification par jeton, à restreindre si un site web les appelle.
- **Drapeaux internes** (`m3ak.system`, `m3ak.system_status_change`) : ils lèvent des contrôles pendant une fonction. Ils ne sont pas posables par un utilisateur aujourd'hui (l'API n'expose pas `set_config`). Ne jamais ajouter de fonction qui les pose à partir d'un paramètre.
- **Photos en attente d'envoi** : stockées sans chiffrement applicatif dans le dossier de l'application jusqu'à l'envoi, puis effacées.

## À vérifier chez vous (tableau de bord Supabase)

Le fichier local `supabase/config.toml` dit : mot de passe minimum **6 caractères**, confirmation par e-mail **désactivée**, code à usage unique valable **1 heure**. Ce n'est pas forcément votre réglage en ligne. Vérifiez : Authentication → longueur minimale 8 ou plus, confirmation d'e-mail activée, code valable 10 minutes, protection contre les mots de passe divulgués si votre forfait la propose, limites de connexion.

## Dépendances (`npm audit`)

13 alertes (2 critiques, 4 élevées, 7 moyennes). **Toutes sont indirectes** et viennent des outils de développement d'Expo (`@expo/cli`, `metro` : `shell-quote`, `cross-spawn` sous Windows, `ws`, `zod`, `node-forge`). Elles ne sont pas embarquées dans l'application du téléphone ; le risque concerne le PC du développeur. Lancez `npm audit fix` et vérifiez que les tests passent. **N'utilisez pas `--force`** : il propose de rétrograder Expo.

## Ce qui a été vérifié et est correct

- **Secrets** : aucun dans le dépôt ni dans l'historique (seulement `.env.example`). Seule la clé publique « anon » est dans l'application, ce qui est normal. La clé Gemini est stockée côté serveur dans une table sans aucune politique d'accès : l'application ne peut ni la lire ni l'écrire (un employé reçoit « permission denied », testé). Un test automatique (`privacy.test.ts`) interdit les clés globales.
- **Base de données** (base reconstruite depuis les 122 migrations) : 100 % des tables ont la RLS ; aucune politique « vrai pour tous » ; aucune vue qui contourne la RLS ; les 11 espaces de stockage sont privés, avec limites de taille et de type pour les documents ; toutes les fonctions `SECURITY DEFINER` fixent leur `search_path` ; celles qui n'ont pas de contrôle d'identité apparent sont des déclencheurs ou vérifient `is_platform_admin()`.
- **Sondes d'attaque exécutées en tant qu'employé** : se promouvoir propriétaire, retirer sa restriction de filiale, s'ajouter à une autre agence, ajouter un propriétaire, renommer l'agence, lire ou modifier les données d'une autre agence, lire les clés Gemini, devenir administrateur de la plateforme, changer l'abonnement, lire le journal d'audit, saisir un paiement fictif ou changer la caution bloquée (avec le réglage par défaut « les employés n'encaissent pas ») : **toutes refusées**. Seules les écritures de prix (corrigées) passaient.
- **Test d'audit automatique** : `security-audit.test.sql` essaie chaque fonction avec les identifiants d'une autre agence, d'un compte sans agence et d'un visiteur ; la suite SQL complète passe.
- **Fonctions serveur** : toutes exigent une session (ou un secret comparé en temps constant pour `send-push`) ; la lecture des données se fait d'abord avec les droits de l'utilisateur (RLS), le rôle service n'est utilisé qu'ensuite et sur des chemins vérifiés (`pathUnder`) ; la clé Google est envoyée par en-tête et masquée des messages d'erreur ; limites de taille d'image et de message ; limite quotidienne sur le chat et les recommandations.
- **Génération des contrats et rapports** (HTML puis PDF) : tous les textes saisis sont échappés avant d'entrer dans la page ; la console admin n'utilise ni `innerHTML` ni `eval`, a une CSP stricte, et garde sa session seulement le temps de l'onglet.
- **Invitations** : code personnel lié à l'adresse e-mail, à usage unique, avec expiration ; règles de rôle appliquées par la base.
