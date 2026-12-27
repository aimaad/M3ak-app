import { useState } from 'react';

/**
 * État du « tirer pour rafraîchir » : le rond n'apparaît QUE quand l'utilisateur tire lui-même la liste.
 * Les rechargements automatiques (retour sur un écran, données périmées) se font en silence : les lier à `isFetching` faisait apparaître
 * une bande blanche en haut de l'écran à chaque retour.
 */
export function usePullRefresh(refetch: () => unknown): { refreshing: boolean; onRefresh: () => void } {
  const [refreshing, setRefreshing] = useState(false);
  const onRefresh = () => {
    setRefreshing(true);
    void Promise.resolve(refetch()).catch(() => undefined).finally(() => setRefreshing(false));
  };
  return { refreshing, onRefresh };
}
