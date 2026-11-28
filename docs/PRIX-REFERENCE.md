# Barème de référence BIBIP : comment le remplir et l'importer

Le barème de référence donne aux agences des prix de départ issus de **vrais devis de garages**, par ville et par catégorie de voiture.
Il est géré **uniquement par BIBIP** : aucune agence ne peut le lire ni le modifier. Chaque agence ne reçoit que SA ligne de référence
(celle de sa ville, sinon la nationale), à côté de son propre barème.

## Le fichier

Le modèle vide est `supabase/reference-prices/modele-prix-reference.csv` : **30 lignes** (15 lignes × 2 catégories : Économique et SUV), la ville est
préremplie « Casablanca » (laissez-la vide pour un prix **national**). Il reste à remplir `prix_bas`, `prix_median`, `prix_haut`, `nb_devis` et `date`.

Colonnes : `ville,categorie,zone,type,gravite,reparation,prix_bas,prix_median,prix_haut,nb_devis,date` et, **facultatives**, `source` (`devis_garages` par défaut, `reparations_reelles`, `recherche_web`) et `confiance` (`haute` par défaut, `moyenne`, `basse`).
Exemple : `Casablanca,SUV,portiere,rayure,profonde,peinture_element,900,1100,1400,4,2026-12-05`

| Cas | Zone | Type | Gravité | Réparation |
|---|---|---|---|---|
| 1. Rayure légère sur une portière | portiere | rayure | legere | polish |
| 2. Rayure profonde sur une portière | portiere | rayure | profonde | peinture_element |
| 3. Rayure sur un pare-chocs | pare_chocs | rayure | moyenne | peinture_pare_chocs |
| 4. Petite bosse sans peinture | portiere | bosse | legere | debosselage |
| 5. Bosse avec peinture (portière ou aile) | portiere | bosse | moyenne | debosselage_peinture |
| 5b. Bosse importante : avec peinture | portiere | bosse | profonde | debosselage_peinture |
| 5c. Bosse importante : élément à remplacer | portiere | bosse | profonde | remplacement_piece |
| 6. Pare-chocs à remplacer | pare_chocs | fissure | profonde | remplacement_piece |
| 7. Jante frottée | jante | jante_frottee | moyenne | renovation_jante |
| 8a. Rétroviseur cassé : coque | retroviseur | fissure | moyenne | remplacement_coque |
| 8b. Rétroviseur cassé : complet | retroviseur | fissure | profonde | remplacement_retroviseur |
| 9a. Pare-brise : impact réparé | pare_brise | eclat | legere | reparation_impact |
| 9b. Pare-brise : remplacé | pare_brise | fissure | profonde | remplacement_piece |
| 10a. Siège : tache | siege | tache | legere | nettoyage |
| 10b. Siège : brûlure | siege | brulure | moyenne | reparation_siege |

Valeurs acceptées : catégories `economique, compacte, berline, suv, utilitaire, minibus, luxe` · zones `portiere, pare_chocs, capot, jante, retroviseur, pare_brise, siege`
· gravités `legere, moyenne, profonde`. Les prix sont en MAD, `prix_bas ≤ prix_median ≤ prix_haut`, `date` au format AAAA-MM-JJ (jamais dans le futur).
Les valeurs pour lesquelles le prix dépend de la catégorie (les autres catégories) se déduisent des coefficients de l'agence.

## L'import

```
npm run import:reference-prices -- fichier.csv --check     # vérifie seulement
npm run import:reference-prices -- fichier.csv             # vérifie puis importe
```

* La clé de service est lue dans `SUPABASE_URL` et `SUPABASE_SERVICE_ROLE_KEY` (variables d'environnement ou fichier `.env.local`, jamais versionné). Elle n'existe **jamais dans l'app**.
* Chaque ligne est validée. À la moindre erreur, le fichier est **refusé en entier** et les lignes fautives sont listées (numéro de ligne du fichier).
* La base refait exactement les mêmes contrôles : même avec un autre outil, un fichier faux ne passe pas.
* Réimporter un cas déjà présent (même ville, catégorie, zone, type, gravité, réparation) remplace l'ancienne ligne.
* Une référence de plus de 12 mois est marquée « à actualiser » chez les agences.

## Estimations faites à partir de prix publics en ligne

Un fichier peut porter `source = recherche_web` (estimation à partir de prix publics marocains en ligne) et une `confiance`.
* Affichage chez l'agence : « Estimation BIBIP (prix publics en ligne, nov. 2026) » — jamais « devis de garages ».
* `confiance = basse` : marquée « estimation à vérifier », et **jamais reprise** par « Partir du barème de référence BIBIP » (ni au démarrage d'une nouvelle agence) : la case garde le prix de l'agence, la référence reste affichée à côté.
* `nb_devis` = nombre de prix publics consultés pour la ligne.

## Fichier fourni : `supabase/reference/prix-reference-estimation-web.csv`

* **Origine des prix** : estimation faite à partir de **prix publics marocains trouvés en ligne** (recherche de novembre 2026), et NON de devis de garages. Chaque ligne porte `source = recherche_web` et une `confiance` (haute, moyenne ou basse) selon le nombre et la cohérence des prix trouvés ; `nb_devis` = nombre de prix publics consultés.
* **Contenu** : 30 lignes, Casablanca, catégories Économique (15) et SUV (15), date de collecte 2026-11-28. Les 10 lignes à confiance basse ne sont jamais reprises par « Partir du barème de référence BIBIP ».
* **Version** : fourchette du rétroviseur complet corrigée (Économique 350 – 600 – 1 200, SUV 450 – 900 – 1 500). Ce fichier remplace toute version précédente.
* **Import** : à faire par BIBIP avec la clé de service (`npm run import:reference-prices -- supabase/reference/prix-reference-estimation-web.csv`, d'abord avec `--check`). Rien n'est importé automatiquement. Réimporter le fichier met les lignes à jour, sans doublon.
