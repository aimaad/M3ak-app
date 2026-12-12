import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { fetchLateOverview, noteCallResult, noteLateMessage, setCustomerBlocked } from './api';
import type { CallResult } from './model';

export const lateOverviewKey = (rentalId: string) => ['rentals', rentalId, 'late-overview'] as const;

/** La fiche se relit chaque minute tant qu'elle est ouverte (les frais de retard avancent avec le temps). */
export function useLateOverview(rentalId: string | undefined, active: boolean) {
  return useQuery({ queryKey: lateOverviewKey(rentalId ?? ''), queryFn: () => fetchLateOverview(rentalId as string), enabled: !!rentalId && active, refetchInterval: active ? 60_000 : false });
}

export function useLateActions(rentalId: string) {
  const queryClient = useQueryClient();
  const refresh = () => queryClient.invalidateQueries({ queryKey: lateOverviewKey(rentalId) });
  return {
    callResult: useMutation({ mutationFn: (result: Exclude<CallResult, null>) => noteCallResult(rentalId, result), onSuccess: refresh }),
    messageSent: useMutation({ mutationFn: () => noteLateMessage(rentalId), onSuccess: refresh }),
    block: useMutation({
      mutationFn: ({ customerId, blocked }: { customerId: string; blocked: boolean }) => setCustomerBlocked(customerId, blocked, rentalId),
      onSuccess: () => { void refresh(); void queryClient.invalidateQueries({ queryKey: ['customers'] }); },
    }),
    refresh,
  };
}
