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

/**
 * Déconnexion ou session expirée : on retire TOUS les écrans de la pile avant d'ouvrir la connexion. Avec un simple `replace`, les écrans précédents restaient
 * dessous : un glissement vers la droite depuis la connexion rouvrait les écrans de la personne précédente.
 */
export function leaveToLogin(): void {
  if (router.canDismiss()) router.dismissAll();
  router.replace('/login');
}

/**
 * « Retour » sûr : revient en arrière s'il y a un écran précédent ; sinon (écran ouvert directement depuis une notification, après un redémarrage…) va à l'Accueil
 * au lieu de ne rien faire, ce qui laissait l'utilisateur bloqué sur l'écran sans aucun moyen d'en sortir.
 */
export function safeBack(fallback: Href = '/accueil'): void {
  const canGoBack = typeof router.canGoBack === 'function' ? router.canGoBack() : true;
  if (canGoBack) router.back();
  else router.replace(fallback);
}
