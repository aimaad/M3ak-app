import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { closeRentalFile, confirmDepositRefund, confirmDueCollected, getClosureState } from './api';
import type { DueMethod, RefundMethod } from './model';

const stateKey = (rentalId: string) => ['closure-state', rentalId] as const;

export function useClosureState(rentalId: string | undefined, enabled = true) {
  return useQuery({ queryKey: stateKey(rentalId ?? ''), queryFn: () => getClosureState(rentalId as string), enabled: !!rentalId && enabled });
}

/** Après chaque geste : l'état du dossier, la fiche, les listes et les voitures se rafraîchissent. */
function useRefresh(rentalId: string) {
  const queryClient = useQueryClient();
  return () => {
    for (const key of [stateKey(rentalId), ['rentals'], ['deposits', rentalId], ['payments'], ['vehicles'], ['settlement'], ['payments', rentalId]]) void queryClient.invalidateQueries({ queryKey: key });
  };
}

export function useConfirmRefund(rentalId: string) {
  const refresh = useRefresh(rentalId);
  return useMutation({ mutationFn: (method: RefundMethod) => confirmDepositRefund(rentalId, method), onSuccess: refresh });
}

export function useConfirmDue(rentalId: string) {
  const refresh = useRefresh(rentalId);
  return useMutation({ mutationFn: (method: DueMethod) => confirmDueCollected(rentalId, method), onSuccess: refresh });
}

export function useCloseFile(rentalId: string) {
  const refresh = useRefresh(rentalId);
  return useMutation({ mutationFn: () => closeRentalFile(rentalId), onSuccess: refresh });
}
