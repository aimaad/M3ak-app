// Accessoires loués avec une location (siège bébé, GPS…). Le prix est TOUJOURS calculé par le serveur : l'app n'envoie que des quantités,
// et un employé ne reçoit jamais un seul montant (le serveur renvoie `null` à sa place).
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { getSupabase } from '@/lib/supabase';

import { type AccessorySelection, type RentableAccessory, type RentalAccessory } from './accessories-logic';

export * from './accessories-logic';

const numOrNull = (v: unknown) => (v === null || v === undefined ? null : Number(v));

export async function listRentableAccessories(agencyId: string, startISO: string, endISO: string, excludeRentalId?: string | null): Promise<RentableAccessory[]> {
  const { data, error } = await getSupabase().rpc('list_rentable_accessories', { p_agency_id: agencyId, p_start: startISO, p_end: endISO, p_exclude_rental: excludeRentalId ?? null });
  if (error) throw error;
  return ((data ?? []) as Record<string, unknown>[]).map((r) => ({ key: r.key as string, label: (r.label as string | null) ?? null, dailyPrice: numOrNull(r.daily_price), available: numOrNull(r.available) }));
}

export async function listRentalAccessories(rentalId: string): Promise<RentalAccessory[]> {
  const { data, error } = await getSupabase().rpc('list_rental_accessories', { p_rental_id: rentalId });
  if (error) throw error;
  return ((data ?? []) as Record<string, unknown>[]).map((r) => ({ key: r.key as string, label: (r.label as string | null) ?? null, quantity: Number(r.quantity), unitPrice: numOrNull(r.unit_price), lineTotal: numOrNull(r.line_total) }));
}

export async function setRentalAccessories(rentalId: string, selection: AccessorySelection): Promise<void> {
  const items = Object.entries(selection).filter(([, quantity]) => quantity > 0).map(([key, quantity]) => ({ key, quantity }));
  const { error } = await getSupabase().rpc('set_rental_accessories', { p_rental_id: rentalId, p_items: items });
  if (error) throw error;
}

export async function setRentalAccessory(rentalId: string, key: string, quantity: number): Promise<void> {
  const { error } = await getSupabase().rpc('set_rental_accessory', { p_rental_id: rentalId, p_key: key, p_quantity: quantity });
  if (error) throw error;
}

export function useRentableAccessories(agencyId: string | undefined, startISO: string | null, endISO: string | null, excludeRentalId?: string | null) {
  return useQuery({
    queryKey: ['rentable-accessories', agencyId, startISO, endISO, excludeRentalId ?? null],
    queryFn: () => listRentableAccessories(agencyId as string, startISO as string, endISO as string, excludeRentalId),
    enabled: !!agencyId && !!startISO && !!endISO,
  });
}

export function useRentalAccessories(rentalId: string | undefined) {
  return useQuery({ queryKey: ['rental-accessories', rentalId], queryFn: () => listRentalAccessories(rentalId as string), enabled: !!rentalId });
}

export function useSetRentalAccessory(rentalId: string | undefined) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (i: { key: string; quantity: number }) => setRentalAccessory(rentalId as string, i.key, i.quantity),
    onSuccess: () => Promise.all([
      client.invalidateQueries({ queryKey: ['rental-accessories', rentalId] }),
      client.invalidateQueries({ queryKey: ['rentable-accessories'] }),
      client.invalidateQueries({ queryKey: ['inspection-equipment'] }),
      client.invalidateQueries({ queryKey: ['rentals'] }),
      client.invalidateQueries({ queryKey: ['rental', rentalId] }),
    ]),
  });
}
