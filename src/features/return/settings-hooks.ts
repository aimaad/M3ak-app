import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import {
  addEquipment, getReturnRules, listDamagePrices, listEquipment, listInspectionEquipment, listKeyPrices, resetDamagePrices, resetEquipment, saveReturnRules, setDamagePrice, setKeyPrice, updateEquipment,
  type ReturnRules,
} from './settings-api';

export function useReturnRules(agencyId: string | undefined) {
  return useQuery({ queryKey: ['return-rules', agencyId], queryFn: () => getReturnRules(agencyId as string), enabled: !!agencyId });
}
export function useSaveReturnRules(agencyId: string | undefined) {
  const client = useQueryClient();
  return useMutation({ mutationFn: (rules: ReturnRules) => saveReturnRules(agencyId as string, rules), onSuccess: () => client.invalidateQueries({ queryKey: ['return-rules', agencyId] }) });
}

export function useEquipmentSettings(agencyId: string | undefined) {
  const client = useQueryClient();
  const refresh = () => Promise.all([client.invalidateQueries({ queryKey: ['equipment', agencyId] }), client.invalidateQueries({ queryKey: ['inspection-equipment', agencyId] }), client.invalidateQueries({ queryKey: ['key-prices', agencyId] })]);
  return {
    list: useQuery({ queryKey: ['equipment', agencyId], queryFn: () => listEquipment(agencyId as string), enabled: !!agencyId }),
    keyPrices: useQuery({ queryKey: ['key-prices', agencyId], queryFn: () => listKeyPrices(agencyId as string), enabled: !!agencyId }),
    update: useMutation({ mutationFn: (i: { id: string; price?: number; active?: boolean; rentable?: boolean; dailyPrice?: number; stock?: number | null }) => updateEquipment(i.id, { price: i.price, active: i.active, rentable: i.rentable, daily_price: i.dailyPrice, stock: i.stock }), onSuccess: refresh }),
    add: useMutation({ mutationFn: (i: { label: string; price: number }) => addEquipment(agencyId as string, i.label, i.price), onSuccess: refresh }),
    reset: useMutation({ mutationFn: () => resetEquipment(agencyId as string), onSuccess: refresh }),
    setKeyPrice: useMutation({ mutationFn: (i: { vehicleId: string; amount: number | null }) => setKeyPrice(agencyId as string, i.vehicleId, i.amount), onSuccess: refresh }),
  };
}

export function useDamagePrices(agencyId: string | undefined) {
  const client = useQueryClient();
  const refresh = () => client.invalidateQueries({ queryKey: ['damage-prices', agencyId] });
  return {
    list: useQuery({ queryKey: ['damage-prices', agencyId], queryFn: () => listDamagePrices(agencyId as string), enabled: !!agencyId }),
    set: useMutation({ mutationFn: (i: { category: string; severity: string; amount: number }) => setDamagePrice(agencyId as string, i.category, i.severity, i.amount), onSuccess: refresh }),
    reset: useMutation({ mutationFn: () => resetDamagePrices(agencyId as string), onSuccess: refresh }),
  };
}

/** Les équipements que l'inspection fait contrôler (noms seulement). */
export function useInspectionEquipment(agencyId: string | undefined, rentalId?: string | null) {
  return useQuery({ queryKey: ['inspection-equipment', agencyId, rentalId ?? null], queryFn: () => listInspectionEquipment(agencyId as string, rentalId), enabled: !!agencyId });
}
