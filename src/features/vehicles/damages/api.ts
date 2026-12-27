import { useQuery } from '@tanstack/react-query';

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
