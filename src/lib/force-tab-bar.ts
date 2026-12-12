import { useEffect, useSyncExternalStore } from 'react';

// Par défaut la barre du bas est masquée sur les écrans de détail. Une page qui veut l'afficher quand même (billet en retard)
// le demande ici ; la demande est retirée quand la page est quittée.
let forced = 0;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

export function useForcedTabBar(): boolean {
  return useSyncExternalStore((cb) => { listeners.add(cb); return () => { listeners.delete(cb); }; }, () => forced > 0, () => false);
}

/** À appeler depuis une page de détail qui doit garder la barre d'onglets visible. */
export function useKeepTabBar(active = true): void {
  useEffect(() => {
    if (!active) return;
    forced += 1; emit();
    return () => { forced -= 1; emit(); };
  }, [active]);
}
