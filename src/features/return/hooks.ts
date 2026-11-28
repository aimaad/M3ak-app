import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { adjustLine, computeSettlement, getSettlement, setLineEnabled, signSettlement, validateSettlement } from './api';

const key = (rentalId: string) => ['settlement', rentalId] as const;

export function useSettlement(rentalId: string | undefined, enabled = true) {
  return useQuery({ queryKey: key(rentalId ?? ''), queryFn: () => getSettlement(rentalId as string), enabled: !!rentalId && enabled });
}

export function useSettlementActions(rentalId: string) {
  const client = useQueryClient();
  const refresh = () => client.invalidateQueries({ queryKey: key(rentalId) });
  return {
    compute: useMutation({ mutationFn: (reset: boolean) => computeSettlement(rentalId, reset), onSuccess: refresh }),
    adjust: useMutation({ mutationFn: (i: { lineId: string; amount: number; reason: string }) => adjustLine(i.lineId, i.amount, i.reason), onSuccess: refresh }),
    enable: useMutation({ mutationFn: (i: { lineId: string; enabled: boolean; reason: string }) => setLineEnabled(i.lineId, i.enabled, i.reason), onSuccess: refresh }),
    sign: useMutation({ mutationFn: (i: { settlementId: string; path: string; sha256: string }) => signSettlement(i.settlementId, i.path, i.sha256), onSuccess: refresh }),
    validate: useMutation({
      mutationFn: (settlementId: string) => validateSettlement(settlementId),
      onSuccess: () => { void refresh(); void client.invalidateQueries({ queryKey: ['deposit', rentalId] }); void client.invalidateQueries({ queryKey: ['payments'] }); },
    }),
  };
}
