// Options communes à toutes les piles d'écrans de l'application (une seule définition, pour que tous les écrans se comportent pareil).
// iOS : glisser le doigt vers la droite, depuis N'IMPORTE OÙ sur l'écran, revient à l'écran précédent (sans cette option, seul le tout petit bord gauche réagit
// sur iOS 18 et avant). Les écrans où un glissement serait dangereux (signature, création de location) le désactivent eux-mêmes avec `gestureEnabled: false`.
export const STACK_SCREEN_OPTIONS = { headerShown: false, fullScreenGestureEnabled: true } as const;
