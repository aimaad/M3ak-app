import { router, type Href } from 'expo-router';

/**
 * Fin d'un assistant (ajout d'une voiture ou d'un client, signature…) : on revient à la LISTE en retirant tous les écrans de l'assistant de la pile,
 * puis on ouvre éventuellement une fiche par-dessus. Avec `router.replace`, les écrans de l'assistant restaient en dessous : « retour » rouvrait le
 * début de l'assistant déjà terminé (le bug « à chaque fois que j'ouvre Flotte, je retrouve cette page »).
 */
export function finishWizard(list: Href, then?: Href): void {
  router.dismissTo(list);
  if (then) router.push(then);
}
