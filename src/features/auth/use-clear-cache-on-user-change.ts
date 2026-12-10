import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef } from 'react';

/**
 * Vide TOUTES les données en mémoire (clients, contrats, CIN…) dès que la personne connectée change ou se déconnecte. Sans cela, quelqu'un qui se connecte juste après
 * sur le même téléphone voyait, un instant, les données de l'agence précédente : chaque liste affiche d'abord ce qu'elle a déjà en mémoire, puis se recharge.
 * La première détection de la session au démarrage ne vide rien (rien n'a encore été chargé).
 */
export function useClearCacheOnUserChange(userId: string | null | undefined, isLoading: boolean): void {
  const queryClient = useQueryClient();
  const previous = useRef<string | null | undefined>(undefined);
  useEffect(() => {
    if (isLoading) return;
    const current = userId ?? null;
    if (previous.current !== undefined && previous.current !== current) queryClient.clear();
    previous.current = current;
  }, [userId, isLoading, queryClient]);
}
