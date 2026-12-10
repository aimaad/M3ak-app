# Audit des parcours entre les pages — 10 décembre 2026

Vérification de la navigation de toute l'application : onglets, assistants (ajout de voiture, de client, départ, retour, inspection), boutons « retour », déconnexion, état des données entre deux écrans. Méthode : relecture de tous les appels de navigation (`router.push`, `replace`, `back`…), puis **simulation de la navigation réelle** dans les tests, avec les vrais fichiers de mise en page de l'application (`src/app/__tests__/tab-navigation.test.tsx`, 22 scénarios). Je n'ai pas pu essayer l'application sur un téléphone : voir « À vérifier sur le téléphone ».

## Le bug signalé : « à chaque fois que j'ouvre Flotte, je retrouve la page d'inspection »

Trois causes se cumulaient, toutes corrigées.

1. **La voiture restait « à inspecter » après son inspection.** Le parcours de retour exige l'inspection AVANT la clôture, mais la clôture remettait toujours la voiture « à inspecter », et rien ne la libérait ensuite. La carte « À inspecter » et le bouton « Inspecter » revenaient donc à chaque ouverture de Flotte. *Correction (migration 0125)* : inspection de retour faite → la voiture est « disponible » ; inspection faite après coup (depuis Flotte) → elle est libérée ; les voitures déjà dans ce cas sont libérées une fois.
2. **« Retour » ne ramenait pas à l'écran d'origine.** Ouvrir un écran d'un autre onglet (la location depuis Flotte) puis revenir envoyait sur l'Accueil, et l'autre onglet gardait l'écran ouvert : on le retrouvait plus tard à la place de sa liste. *Correction* : les onglets reviennent à l'écran d'où l'on vient, et les piles laissées dans l'autre onglet sont nettoyées.
3. **Le bouton « Inspecter » ouvrait l'ancien écran d'inspection** (8 photos, ancien rapport). Il lance maintenant directement les mêmes modules que l'inspection de départ et de retour (tour → intérieur → carte), en inspection de « retour » de la dernière location terminée, et revient à la liste (ou à la fiche) à la fin.

## Autres défauts du même type, corrigés

| Défaut | Effet | Correction |
|---|---|---|
| Fin d'une inspection : retour à l'écran « état » par `replace` | l'écran « état » apparaissait **deux fois** ; il fallait deux « retour » | `dismissTo` : retour à l'écran existant |
| Départ ou retour terminé : « Voir le dossier » par `replace` | les écrans du parcours (documents, état, signature…) restaient dessous : **« retour » rouvrait un départ déjà fait** | `dismissTo` : la pile du parcours disparaît |
| Ajout d'une voiture : « Voir dans Ma flotte » par `replace` | « retour » depuis la flotte rouvrait **le début de l'assistant** | aide commune `finishWizard` |
| Ajout d'un client terminé | « retour » depuis la fiche rouvrait **le formulaire de création** | `finishWizard` |
| Signature d'un contrat | la page du contrat s'empilait deux fois | `dismissTo` |
| Calendrier des locations → « voir la liste » | la liste s'empilait une 2e fois | `dismissTo` |
| Anciens écrans de départ, de retour et d'inspection encore atteignables (page du contrat, parcours d'une location terminée, Flotte) | **deux façons différentes de démarrer ou de clôturer une location** ; l'ancienne contournait la retenue sur la caution | ces adresses redirigent vers le parcours actuel ; l'ancien écran de capture est supprimé |
| Écrans de parcours ouverts pour une location dans le mauvais état (ancien lien, notification) | signature de départ pour une location déjà partie, clôture d'une location annulée | garde : retour à la fiche de la location |
| Location introuvable (supprimée, autre agence) | **cercle de chargement infini** | message « introuvable » et bouton retour |
| Bouton « retour » sur un écran ouvert directement (notification) | **ne faisait rien** : impossible de sortir de l'écran | « retour » sûr : mène à l'Accueil (19 écrans) |
| Listes jamais rechargées en revenant sur un onglet | une voiture libérée par le serveur restait « à inspecter » à l'écran | rechargement quand l'écran redevient visible (Accueil, Flotte, Locations, Clients et leurs fiches) |
| Déconnexion | les **données de l'agence précédente restaient en mémoire** et les écrans précédents dans la pile (glissement vers la droite depuis la connexion) | mémoire vidée à chaque changement de personne ; pile vidée avant la connexion |

## Ce qui a été vérifié et est correct

- **Toutes les adresses écrites dans le code** correspondent à un écran qui existe (test automatique `route-targets.test.ts`).
- Écrans de signature et de création de location : le glissement de retour y reste désactivé exprès.
- Anciens liens et écrans d'inspection : redirections testées.
- Accès réservés au propriétaire (réglages de l'entreprise) : redirection en place.

## Pas corrigé : à décider

- **La fiche d'une location terminée affiche encore l'ancien « parcours »** (étapes caution, dommages). La retenue sur la caution se règle aussi dans le nouveau parcours de retour : il y a donc **deux endroits pour traiter la caution**. Je recommande de ne garder que le nouveau, mais cela touche à l'argent : à décider avec vous.
- **Fiches non rechargées automatiquement** : les écrans secondaires (contrat, maintenance, fiche d'une inspection) ne se rechargent qu'à la réouverture. Sans conséquence constatée.

## À vérifier sur le téléphone

1. Flotte → une voiture à inspecter → « Inspecter » → faire l'inspection → « retour » : on revient à la fiche, puis à la liste, et la voiture n'est plus « à inspecter ».
2. Ouvrir une location depuis Clients, puis « retour » : on revient à la fiche du client.
3. Ajouter une voiture jusqu'à la fin, « Voir dans Ma flotte », puis « retour » : on ne revient pas dans l'assistant.
4. Se déconnecter, se connecter avec un autre compte : aucune donnée de l'ancien compte, aucun retour possible.
5. Android : le bouton retour du téléphone suit le même chemin.
