// Piles d'écrans « orphelines » des onglets. Quand on ouvre depuis un onglet un écran qui appartient à un AUTRE onglet (par exemple une location depuis Flotte),
// la pile de cet autre onglet ne contient que cet écran, sans sa liste en dessous. Si on repart sans la nettoyer, l'onglet se rouvrirait plus tard sur cet écran
// au lieu de sa liste (le bug « à chaque fois que j'ouvre Locations, je retrouve la page d'inspection »). Logique pure + hook branché sur la barre d'onglets.
import { useEffect, useRef } from 'react';

import { setSingleScreenOnTop } from './edge-swipe';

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

/** Routes de chaque pile d'onglet à un instant donné, et onglet affiché. */
export type StackSnapshot = { index: number; stacks: Record<string, string[]> };

export function snapshotOf(state: TabBarState): StackSnapshot {
  return { index: state.index, stacks: Object.fromEntries(state.routes.map((route) => [route.key, route.state?.routes.map((r) => r.key) ?? []])) };
}

export type CrossTabPush = { tabKey: string; stackKey: string; stack: StackState; keep: { key: string; name: string }[] };

/**
 * Détecte un écran ouvert DEPUIS un autre onglet (ex. « Planning » depuis l'Accueil, alors que l'onglet Locations avait déjà sa liste) : l'onglet affiché
 * vient de changer ET sa pile a reçu de nouveaux écrans. L'écran s'empilait alors sur la liste de cet onglet, et « retour » rouvrait cette liste au lieu de
 * ramener à l'écran d'origine. On ne garde que les nouveaux écrans : « retour » (bouton, glissement, Samsung) remonte alors l'historique des onglets.
 */
export function crossTabPush(previous: StackSnapshot | null, state: TabBarState): CrossTabPush | null {
  if (!previous || previous.index === state.index) return null;
  const focused = state.routes[state.index];
  const stack = focused?.state;
  const before = previous.stacks[focused?.key ?? ''] ?? [];
  if (!stack || before.length === 0) return null;
  const keep = stack.routes.filter((route) => !before.includes(route.key));
  if (keep.length === 0 || keep.length === stack.routes.length) return null;
  return { tabKey: focused.key, stackKey: stack.key, stack, keep };
}

/** Vrai quand l'écran affiché est seul dans la pile de son onglet et n'est pas la liste : le glissement natif d'iOS n'a alors rien à retirer. */
export function singleScreenOnTop(state: TabBarState): boolean {
  const stack = state.routes[state.index]?.state;
  return !!stack && stack.routes.length === 1 && stack.routes[0].name !== TAB_ROOT_SCREEN;
}

type Dispatch = (action: { type: 'RESET'; payload: StackState & { stale: false }; target: string }) => void;

/**
 * Remet à zéro (sur la liste) les piles orphelines des onglets qu'on vient de quitter. React Navigation exige un état COMPLET pour une remise à zéro :
 * on reprend l'état actuel de la pile (clé, noms des écrans, type…) en ne gardant qu'un seul écran, la liste.
 */
export function useResetStaleTabStacks(state: TabBarState, descriptors: Record<string, { navigation: { dispatch: Dispatch } }>): void {
  const previous = useRef<StackSnapshot | null>(null);
  useEffect(() => {
    // Comparaison avec l'état du rendu précédent, puis on mémorise l'état actuel.
    const push = crossTabPush(previous.current, state);
    previous.current = snapshotOf(state);
    setSingleScreenOnTop(singleScreenOnTop(state));
    if (push) descriptors[push.tabKey]?.navigation.dispatch({ type: 'RESET', payload: { ...push.stack, index: push.keep.length - 1, routes: push.keep, stale: false }, target: push.stackKey });
  });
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
