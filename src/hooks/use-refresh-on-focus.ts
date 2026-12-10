import { useQueryClient } from '@tanstack/react-query';
import { useFocusEffect } from 'expo-router';
import { useCallback, useRef } from 'react';

/**
 * Recharge les données listées chaque fois que l'écran REDEVIENT visible (retour sur l'onglet, retour d'un écran ouvert par-dessus).
 * Les onglets restent montés : sans cela, une liste garde ce qu'elle avait au premier chargement et ne voit pas ce que le serveur a changé entre-temps
 * (une voiture libérée après une inspection, un paiement saisi ailleurs…). La première ouverture ne recharge pas : les données viennent d'arriver.
 */
export function useRefreshOnFocus(queryKeys: readonly (readonly unknown[])[]): void {
  const queryClient = useQueryClient();
  const firstFocus = useRef(true);
  const signature = JSON.stringify(queryKeys);
  useFocusEffect(
    useCallback(() => {
      if (firstFocus.current) {
        firstFocus.current = false;
        return;
      }
      for (const queryKey of JSON.parse(signature) as unknown[][]) void queryClient.invalidateQueries({ queryKey });
    }, [queryClient, signature])
  );
}
