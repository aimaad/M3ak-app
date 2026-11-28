import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import {
  addEquipment, applyReferenceTariff, getReturnRules, hasPreviousTariff, listCoefficients, listEquipment, listInspectionEquipment, listKeyPrices, listReference, listTariff, resetDamagePrices, resetEquipment, restorePreviousTariff, saveReturnRules, setCoefficient, setKeyPrice, setTariffPrice, updateEquipment,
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

/** Barème des dommages par zone + coefficients + référence BIBIP (propriétaire). */
export function useTariff(agencyId: string | undefined) {
  const client = useQueryClient();
  const refresh = () => Promise.all([
    client.invalidateQueries({ queryKey: ['damage-tariff', agencyId] }), client.invalidateQueries({ queryKey: ['tariff-coefficients', agencyId] }),
    client.invalidateQueries({ queryKey: ['tariff-reference', agencyId] }), client.invalidateQueries({ queryKey: ['tariff-previous', agencyId] }),
  ]);
  return {
    list: useQuery({ queryKey: ['damage-tariff', agencyId], queryFn: () => listTariff(agencyId as string), enabled: !!agencyId }),
    coefficients: useQuery({ queryKey: ['tariff-coefficients', agencyId], queryFn: () => listCoefficients(agencyId as string), enabled: !!agencyId }),
    reference: useQuery({ queryKey: ['tariff-reference', agencyId], queryFn: () => listReference(agencyId as string), enabled: !!agencyId }),
    hasPrevious: useQuery({ queryKey: ['tariff-previous', agencyId], queryFn: () => hasPreviousTariff(agencyId as string), enabled: !!agencyId }),
    set: useMutation({ mutationFn: (i: { zone: string; family: string; severity: string; amount: number }) => setTariffPrice(agencyId as string, i, i.amount), onSuccess: refresh }),
    setCoefficient: useMutation({ mutationFn: (i: { category: string; coefficient: number }) => setCoefficient(agencyId as string, i.category, i.coefficient), onSuccess: refresh }),
    applyReference: useMutation({ mutationFn: () => applyReferenceTariff(agencyId as string), onSuccess: refresh }),
    restore: useMutation({ mutationFn: () => restorePreviousTariff(agencyId as string), onSuccess: refresh }),
    reset: useMutation({ mutationFn: () => resetDamagePrices(agencyId as string), onSuccess: refresh }),
  };
}

/** Les équipements que l'inspection fait contrôler (noms seulement). */
export function useInspectionEquipment(agencyId: string | undefined, rentalId?: string | null) {
  return useQuery({ queryKey: ['inspection-equipment', agencyId, rentalId ?? null], queryFn: () => listInspectionEquipment(agencyId as string, rentalId), enabled: !!agencyId });
}
