// Piles d'écrans « orphelines » des onglets. Quand on ouvre depuis un onglet un écran qui appartient à un AUTRE onglet (par exemple une location depuis Flotte),
// la pile de cet autre onglet ne contient que cet écran, sans sa liste en dessous. Si on repart sans la nettoyer, l'onglet se rouvrirait plus tard sur cet écran
// au lieu de sa liste (le bug « à chaque fois que j'ouvre Locations, je retrouve la page d'inspection »). Logique pure + hook branché sur la barre d'onglets.
import { useEffect } from 'react';

export type StackState = { key: string; index: number; routes: { key: string; name: string }[]; routeNames?: string[]; routeKeySeq?: Record<string, number>; type?: string; stale?: boolean };
export type TabBarRoute = { key: string; name: string; state?: StackState };
export type TabBarState = { index: number; routes: TabBarRoute[] };
export type StaleStack = { tabKey: string; stackKey: string; stack: StackState };

/** Nom de l'écran de liste d'un onglet : la première page de chaque pile. */
export const TAB_ROOT_SCREEN = 'index';

/** Onglets NON affichés dont la pile ne commence pas par leur liste. L'onglet affiché n'est jamais touché (l'utilisateur est dessus). */
export function staleTabStacks(state: TabBarState): StaleStack[] {
  return state.routes.flatMap((route, position) => {
    const stack = route.state;
    if (position === state.index || !stack || stack.routes.length === 0) return [];
    return stack.routes[0].name === TAB_ROOT_SCREEN ? [] : [{ tabKey: route.key, stackKey: stack.key, stack }];
  });
}

type Dispatch = (action: { type: 'RESET'; payload: StackState & { stale: false }; target: string }) => void;

/**
 * Remet à zéro (sur la liste) les piles orphelines des onglets qu'on vient de quitter. React Navigation exige un état COMPLET pour une remise à zéro :
 * on reprend l'état actuel de la pile (clé, noms des écrans, type…) en ne gardant qu'un seul écran, la liste.
 */
export function useResetStaleTabStacks(state: TabBarState, descriptors: Record<string, { navigation: { dispatch: Dispatch } }>): void {
  const stale = staleTabStacks(state);
  const signature = stale.map((s) => `${s.tabKey}:${s.stackKey}:${s.stack.routes.map((r) => r.key).join(',')}`).join('|');
  useEffect(() => {
    for (const { tabKey, stackKey, stack } of stale) {
      descriptors[tabKey]?.navigation.dispatch({ type: 'RESET', payload: { ...stack, index: 0, routes: [{ key: `${TAB_ROOT_SCREEN}-${stackKey}`, name: TAB_ROOT_SCREEN }], stale: false }, target: stackKey });
    }
    // `stale` découle de `signature` : on ne relance que lorsque la liste des piles orphelines change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [signature]);
}
