import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { getSupabase } from '@/lib/supabase';

import { damageFromRow, type DamageRow } from './logic';

const BASE = 'id, zone, type, gravite, source, attribution, statut, created_at, attributed_rental_id, before_photo_id, after_photo_id';
const JOINS = 'first_seen:inspections!first_seen_inspection_id(date_inspection, type), rental:rentals!attributed_rental_id(numero, customer:customers(nom_complet))';
const STATE = 'paid_by_renter, paid_at, paid_note, repaired_at, repair_note';

/**
 * Tous les dommages enregistrés d'une voiture (réparés compris), avec l'inspection où ils ont été vus et la location responsable.
 * Si les colonnes « payé / réparé » ne sont pas encore installées (migration 0157), on relit sans elles.
 */
export async function listVehicleDamageHistory(vehicleId: string): Promise<DamageRow[]> {
  const run = (columns: string) => getSupabase().from('vehicle_damages').select(columns).eq('vehicle_id', vehicleId).order('created_at', { ascending: false }).limit(200);
  let { data, error } = await run(`${BASE}, ${STATE}, ${JOINS}`);
  if (error) ({ data, error } = await run(`${BASE}, ${JOINS}`));
  if (error) throw error;
  return ((data ?? []) as unknown as Record<string, unknown>[]).map(damageFromRow);
}

export function useVehicleDamageHistory(vehicleId: string | undefined) {
  return useQuery({ queryKey: ['vehicle-damage-history', vehicleId], enabled: !!vehicleId, queryFn: () => listVehicleDamageHistory(vehicleId as string) });
}

/** Marque un dommage payé (ou annule). Réservé aux responsables : le serveur refuse les autres. */
export async function setDamagePaid(damageId: string, paid: boolean, note?: string): Promise<void> {
  const { error } = await getSupabase().rpc('set_damage_paid', { p_damage: damageId, p_paid: paid, p_note: note?.trim() || null });
  if (error) throw error;
}

/** Marque un dommage réparé (ou annule). Réservé aux responsables. */
export async function setDamageRepaired(damageId: string, repaired: boolean, note?: string): Promise<void> {
  const { error } = await getSupabase().rpc('set_damage_repaired', { p_damage: damageId, p_repaired: repaired, p_note: note?.trim() || null });
  if (error) throw error;
}

/** Dommages déjà couverts par une retenue sur la caution. Vide si la fonction n'est pas installée ou si l'on n'est pas responsable. */
export async function listDepositCovered(vehicleId: string): Promise<string[]> {
  const { data, error } = await getSupabase().rpc('damage_deposit_covered', { p_vehicle: vehicleId });
  if (error) return [];
  return Array.isArray(data) ? (data as unknown[]).filter((v): v is string => typeof v === 'string') : [];
}

export function useDepositCovered(vehicleId: string | undefined, enabled: boolean) {
  return useQuery({ queryKey: ['vehicle-damage-covered', vehicleId], enabled: !!vehicleId && enabled, queryFn: () => listDepositCovered(vehicleId as string) });
}

export function useDamageActions(vehicleId: string | undefined) {
  const queryClient = useQueryClient();
  const refresh = () => queryClient.invalidateQueries({ queryKey: ['vehicle-damage-history', vehicleId] });
  const paid = useMutation({ mutationFn: (input: { id: string; paid: boolean; note?: string }) => setDamagePaid(input.id, input.paid, input.note), onSuccess: refresh });
  const repaired = useMutation({ mutationFn: (input: { id: string; repaired: boolean; note?: string }) => setDamageRepaired(input.id, input.repaired, input.note), onSuccess: refresh });
  return { paid, repaired };
}
