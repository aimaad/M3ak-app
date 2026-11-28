import { getSupabase } from '@/lib/supabase';

import { localDay } from './day-availability';

export type NextSlot = { start: string; end: string };
export type VehicleSlotInfo = { free: boolean; nextSlot: NextSlot | null; accessoriesShort: string[] };

/**
 * Disponibilité d'une voiture sur une période et prochain créneau libre de la MÊME durée, accessoires choisis compris : calculé par la base
 * (fonction vehicle_availability_info, migration 0109). La contrainte de non-chevauchement de la base reste juge à l'enregistrement.
 */
export async function fetchVehicleSlot(vehicleId: string, startISO: string, endISO: string, accessories: Record<string, number>): Promise<VehicleSlotInfo> {
  const items = Object.entries(accessories).filter(([, quantity]) => quantity > 0).map(([key, quantity]) => ({ key, quantity }));
  const { data, error } = await getSupabase().rpc('vehicle_availability_info', { p_vehicle: vehicleId, p_from: startISO, p_to: endISO, p_accessories: items, p_exclude_rental: null });
  if (error) throw error;
  const info = (data ?? null) as { free?: boolean; accessories_short?: { key: string }[]; next_slot_start?: string | null; next_slot_end?: string | null } | null;
  if (!info) throw new Error('availability_unavailable');
  const short = (info.accessories_short ?? []).map((item) => item.key);
  return {
    free: info.free === true && short.length === 0,
    accessoriesShort: short,
    nextSlot: info.next_slot_start && info.next_slot_end ? { start: info.next_slot_start, end: info.next_slot_end } : null,
  };
}

const pad = (value: number) => String(value).padStart(2, '0');

/** Créneau (instants) → champs de la réservation : jours et heures locales (« 2026-12-12 », « 18:00 »). */
export function slotToDraft(slot: NextSlot): { start: string; heureDepart: string; end: string; heureRetour: string } {
  const from = new Date(slot.start);
  const to = new Date(slot.end);
  return { start: localDay(from), heureDepart: `${pad(from.getHours())}:${pad(from.getMinutes())}`, end: localDay(to), heureRetour: `${pad(to.getHours())}:${pad(to.getMinutes())}` };
}
