import { useSyncExternalStore } from 'react';

// Petit état partagé : « l'écran affiché est seul dans la pile de son onglet » (voir stale-tab-stacks.ts). Sur iOS, le glissement natif ne fonctionne pas
// dans ce cas ; les bandes de bord du glissement (swipe-back.tsx) prennent alors le relais.
let single = false;
const listeners = new Set<() => void>();

export function setSingleScreenOnTop(value: boolean): void {
  if (value === single) return;
  single = value;
  listeners.forEach((listener) => listener());
}

export function useSingleScreenOnTop(): boolean {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => single,
    () => false
  );
}
