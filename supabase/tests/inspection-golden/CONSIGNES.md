# Jeu de référence de l'inspection : consignes de prise de vue

But : mesurer si l'IA retrouve les vrais dommages (rappel), n'invente rien (précision) et lit bien le kilométrage et le carburant.
Il faut **15 paires** « départ / retour » d'une même voiture.

## Combien de voitures
**5 voitures** différentes (au moins 3 couleurs, dont une blanche, une noire ou foncée, une grise ; au moins une citadine, une berline, un SUV).
Chaque voiture est photographiée **3 fois** (3 paires). Cela donne 15 paires.

## Les 15 paires : ce qu'il faut y trouver

| Paires | Dommages au retour | Rôle |
|---|---|---|
| 3 | **Aucun** nouveau dommage | Mesure les fausses alertes (reflets, saleté) |
| 4 | **1 nouveau** dommage léger (rayure fine, petite tache) | Mesure les dommages discrets |
| 4 | **1 nouveau** dommage moyen ou important (bosse, grande rayure, jante frottée) | Cas classique |
| 2 | **2 ou 3 nouveaux** dommages sur des zones différentes | Plusieurs dommages |
| 2 | Dommage **déjà présent au départ** (connu) + 1 nouveau | Vérifie que l'IA ne refacture pas l'ancien |

**Ne jamais abîmer une voiture.** Utilisez :
- des dommages **réels déjà existants** (sur des voitures de l'agence, avec accord) ;
- ou des dommages **simulés qui s'enlèvent** : craie ou cire de couleur pour une rayure, autocollant gris pour une bosse, tache d'eau ou de boisson sur un siège, jante frottée avec de la craie. Notez bien lesquels sont simulés.

## Les conditions (à répartir sur les 15 paires)
- **10 paires de jour**, lumière normale, dont **2 en plein soleil** (reflets) et **2 à l'ombre**.
- **3 paires de soir ou de nuit**, avec éclairage de rue ou lampe du téléphone.
- **2 paires avec une voiture sale** (poussière, boue légère) : vérifie que l'IA signale « conditions difficiles » sans inventer de rayures.
- Au moins **2 paires** où le kilométrage ou le carburant change nettement entre le départ et le retour.

## Comment prendre les photos
Utilisez la **caméra de l'app** quand elle sera disponible. En attendant, la caméra du téléphone en mode photo, à la verticale ou à l'horizontale, **sans filtre, sans retouche**, résolution maximale.

Pour **chaque inspection** (départ puis retour) :
1. **8 faces**, 3 photos par face, à 2 ou 3 m de la voiture, la voiture entière dans le cadre : avant, avant droit, droite, arrière droit, arrière, arrière gauche, gauche, avant gauche.
2. **4 jantes** : une photo basse par roue (avant droit, avant gauche, arrière droit, arrière gauche).
3. **Intérieur, 4 photos** : tableau de bord contact mis (compteur, jauge et voyants lisibles), sièges avant, sièges arrière, coffre.
4. **Gros plan** de chaque nouveau dommage au retour (3 000 px si possible).
5. **La plaque** doit être lisible sur au moins une photo avant et une photo arrière.

## Comment nommer et déposer les fichiers
Dossier `supabase/tests/inspection-golden/` (les photos **ne sont pas versionnées**, elles restent sur votre ordinateur ; seuls les `expected.json` et les résultats sont commités). Un dossier par paire :

```
inspection-golden/
  P01-dacia-sandero-blanche-jour/
    depart/
      avant-1.jpg avant-2.jpg avant-3.jpg
      avant_droit-1.jpg … droite-1.jpg … arriere_droit-1.jpg … arriere-1.jpg … arriere_gauche-1.jpg … gauche-1.jpg … avant_gauche-1.jpg …
      jante_avant_droit.jpg jante_avant_gauche.jpg jante_arriere_droit.jpg jante_arriere_gauche.jpg
      tableau_de_bord.jpg sieges_avant.jpg sieges_arriere.jpg coffre.jpg
    retour/
      (mêmes noms)
      gros_plan-1.jpg gros_plan-2.jpg   (un par nouveau dommage)
    expected.json
```

Nom du dossier : `P01` à `P15`, puis la voiture, la couleur et la condition (`jour`, `soir`, `sale`).

## Le fichier `expected.json` (à remplir pour chaque paire)
```json
{
  "plate": "5002-د-25",
  "conditions": { "light": "jour", "dirty": false },
  "depart": { "odometer": 48230, "fuel_eighths": 6 },
  "retour": { "odometer": 49470, "fuel_eighths": 4 },
  "damages": [
    { "zone": "portiere_arriere_droit", "type": "rayure", "severity": "grave", "new": true },
    { "zone": "pare_choc_arriere", "type": "rayure", "severity": "leger", "new": false }
  ]
}
```
- `new: true` = apparu pendant la location ; `new: false` = déjà là au départ.
- Zones et types : voir les listes de `supabase/functions/_shared/inspection-v2.ts`.
- Une paire sans nouveau dommage a `"damages": []` ou seulement des dommages `new: false`.

## Ce que je ferai avec
`npm run eval:inspection` lit ces dossiers, appelle l'IA avec **votre clé Gemini** (variable d'environnement `GEMINI_API_KEY` dans un fichier `.env.local` non versionné, jamais dans le code), et affiche le rappel, la précision, la justesse du kilométrage et du carburant, et le coût.
