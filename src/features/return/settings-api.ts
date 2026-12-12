// Réglages du propriétaire : règles de retard, équipements et prix, barème des dommages. Tout est réservé au propriétaire et au responsable
// (la base le refuse aux employés) ; l'inspection ne reçoit que les NOMS des équipements (`listInspectionEquipment`), jamais un prix.
import { getSupabase } from '@/lib/supabase';

import type { DepartureTariff, Family, ReferenceCell, Severity, TariffRow, ZoneGroup } from './tariff';

/** Réglage « Les employés peuvent valider la retenue » (propriétaire seulement ; le serveur contrôle). */
export async function setEmployeesCanValidate(agencyId: string, value: boolean): Promise<void> {
  const { error } = await getSupabase().rpc('set_employees_can_validate_retenue', { p_agency_id: agencyId, p_value: value });
  if (error) throw error;
}

export type LateMode = 'hourly' | 'daily' | 'extend' | 'none';
export type ReturnRules = { lateMode: LateMode; toleranceMinutes: number; feePerHour: number; capToDay: boolean; extensionProrata: boolean };

export const DEFAULT_RETURN_RULES: ReturnRules = { lateMode: 'hourly', toleranceMinutes: 60, feePerHour: 50, capToDay: true, extensionProrata: false };

const num = (v: unknown) => Number(v ?? 0);

export async function getReturnRules(agencyId: string): Promise<ReturnRules> {
  const supabase = getSupabase();
  await supabase.rpc('ensure_inspection_pricing', { p_agency_id: agencyId });
  const { data, error } = await supabase.from('agency_inspection_settings_v').select('late_mode, late_tolerance_minutes, late_fee_per_hour, late_cap_to_day, late_extension_prorata, amounts_visible').eq('agency_id', agencyId).maybeSingle();
  if (error) throw error;
  if (!data) return DEFAULT_RETURN_RULES;
  const r = data as Record<string, unknown>;
  return { lateMode: (r.late_mode as LateMode) ?? 'hourly', toleranceMinutes: num(r.late_tolerance_minutes), feePerHour: num(r.late_fee_per_hour), capToDay: r.late_cap_to_day !== false, extensionProrata: r.late_extension_prorata === true };
}

export async function saveReturnRules(agencyId: string, rules: ReturnRules): Promise<void> {
  const { error } = await getSupabase().from('agency_inspection_settings').update({
    late_mode: rules.lateMode, late_tolerance_minutes: Math.max(0, Math.round(rules.toleranceMinutes)), late_fee_per_hour: Math.max(0, rules.feePerHour),
    late_cap_to_day: rules.capToDay, late_extension_prorata: rules.extensionProrata, updated_at: new Date().toISOString(),
  }).eq('agency_id', agencyId);
  if (error) throw error;
}

export type EquipmentCategory = 'securite' | 'roue_outillage' | 'cles_papiers' | 'interieur' | 'accessoires_loues' | 'autre';
export type EquipmentItem = { id: string; key: string; label: string | null; category: EquipmentCategory; price: number; active: boolean; essential: boolean; isDefault: boolean; sort: number; rentable: boolean; dailyPrice: number; stock: number | null };

export async function listEquipment(agencyId: string): Promise<EquipmentItem[]> {
  const supabase = getSupabase();
  await supabase.rpc('ensure_agency_equipment', { p_agency_id: agencyId });
  const { data, error } = await supabase.from('agency_equipment_v').select('*').eq('agency_id', agencyId).order('sort').order('key');
  if (error) throw error;
  return ((data ?? []) as Record<string, unknown>[]).map((r) => ({
    id: r.id as string, key: r.key as string, label: (r.label as string | null) ?? null, category: r.category as EquipmentCategory, price: num(r.price),
    active: r.active !== false, essential: r.essential === true, isDefault: r.is_default === true, sort: num(r.sort),
    rentable: r.rentable === true, dailyPrice: num(r.daily_price), stock: r.stock === null || r.stock === undefined ? null : num(r.stock),
  }));
}
export async function updateEquipment(id: string, patch: { price?: number; active?: boolean; rentable?: boolean; daily_price?: number; stock?: number | null }): Promise<void> {
  const { error } = await getSupabase().from('agency_equipment').update(patch).eq('id', id);
  if (error) throw error;
}
export async function addEquipment(agencyId: string, label: string, price: number): Promise<string> {
  const { data, error } = await getSupabase().rpc('add_agency_equipment', { p_agency_id: agencyId, p_label: label, p_price: price });
  if (error) throw error;
  return data as string;
}
export async function resetEquipment(agencyId: string): Promise<void> {
  const { error } = await getSupabase().rpc('reset_agency_equipment', { p_agency_id: agencyId });
  if (error) throw error;
}

/** Prix de la clé propre à un véhicule (prioritaire sur celui de l'agence). */
export async function listKeyPrices(agencyId: string): Promise<Record<string, number>> {
  const { data, error } = await getSupabase().from('vehicle_equipment_prices_v').select('vehicle_id, amount').eq('agency_id', agencyId).eq('equipment_key', 'cle_telecommande');
  if (error) throw error;
  return Object.fromEntries(((data ?? []) as { vehicle_id: string; amount: number }[]).map((r) => [r.vehicle_id, num(r.amount)]));
}
export async function setKeyPrice(agencyId: string, vehicleId: string, amount: number | null): Promise<void> {
  const supabase = getSupabase();
  if (amount === null) {
    const { error } = await supabase.from('vehicle_equipment_prices').delete().eq('vehicle_id', vehicleId).eq('equipment_key', 'cle_telecommande');
    if (error) throw error;
    return;
  }
  const { error } = await supabase.from('vehicle_equipment_prices').upsert({ vehicle_id: vehicleId, agency_id: agencyId, equipment_key: 'cle_telecommande', amount }, { onConflict: 'vehicle_id,equipment_key' });
  if (error) throw error;
}

/** Barème des dommages par groupe de zones (30 cases) : propriétaire et responsable seulement. */
export async function listTariff(agencyId: string): Promise<TariffRow[]> {
  const supabase = getSupabase();
  await supabase.rpc('ensure_inspection_pricing', { p_agency_id: agencyId });
  const { data, error } = await supabase.from('damage_tariff_v').select('zone_group, family, severity, amount').eq('agency_id', agencyId);
  if (error) throw error;
  return ((data ?? []) as Record<string, unknown>[]).map((r) => ({ zone: r.zone_group as ZoneGroup, family: r.family as Family, severity: r.severity as Severity, amount: num(r.amount) }));
}
export async function setTariffPrice(agencyId: string, cell: { zone: string; family: string; severity: string }, amount: number): Promise<void> {
  const { error } = await getSupabase().from('damage_tariff').update({ amount }).eq('agency_id', agencyId).eq('zone_group', cell.zone).eq('family', cell.family).eq('severity', cell.severity);
  if (error) throw error;
}
export async function resetDamagePrices(agencyId: string): Promise<void> {
  const { error } = await getSupabase().rpc('reset_damage_prices', { p_agency_id: agencyId });
  if (error) throw error;
}

/** Coefficient par catégorie de voiture (prix = barème × coefficient, arrondi à 50). */
export async function listCoefficients(agencyId: string): Promise<Record<string, number>> {
  const { data, error } = await getSupabase().from('agency_category_coefficients_v').select('car_category, coefficient').eq('agency_id', agencyId);
  if (error) throw error;
  return Object.fromEntries(((data ?? []) as { car_category: string; coefficient: number }[]).map((r) => [r.car_category, num(r.coefficient)]));
}
export async function setCoefficient(agencyId: string, category: string, coefficient: number): Promise<void> {
  const { error } = await getSupabase().from('agency_category_coefficients').update({ coefficient }).eq('agency_id', agencyId).eq('car_category', category);
  if (error) throw error;
}

/** Référence BIBIP de la ville de l'agence (sinon nationale), ramenée au prix de base. Aucune ligne brute : seulement ce qui concerne cette agence. */
export async function listReference(agencyId: string): Promise<ReferenceCell[]> {
  const { data, error } = await getSupabase().rpc('reference_tariff_for_agency', { p_agency_id: agencyId });
  if (error) throw error;
  return ((data ?? []) as Record<string, unknown>[]).map((r) => ({
    zone: r.zone_group as ZoneGroup, family: r.family as Family, severity: r.severity as Severity, low: num(r.price_low), median: num(r.price_median), high: num(r.price_high),
    source: r.source as ReferenceCell['source'], confidence: (r.confidence as ReferenceCell['confidence']) ?? 'haute', samples: num(r.sample_count), collectedOn: String(r.collected_on), repair: r.repair_type as string, scope: r.scope as ReferenceCell['scope'], stale: r.stale === true, category: r.category_used as string,
  }));
}
export async function applyReferenceTariff(agencyId: string): Promise<number> {
  const { data, error } = await getSupabase().rpc('apply_reference_tariff', { p_agency_id: agencyId });
  if (error) throw error;
  return num(data);
}
export async function restorePreviousTariff(agencyId: string): Promise<number> {
  const { data, error } = await getSupabase().rpc('restore_previous_tariff', { p_agency_id: agencyId });
  if (error) throw error;
  return num(data);
}
export async function hasPreviousTariff(agencyId: string): Promise<boolean> {
  const { count, error } = await getSupabase().from('damage_tariff_history').select('id', { count: 'exact', head: true }).eq('agency_id', agencyId).is('restored_at', null);
  if (error) throw error;
  return (count ?? 0) > 0;
}

/** Barème en vigueur pour une location (figé quand le contrat est scellé) : sert à l'annexe « Tarifs en cas de dommage ». */
export async function getDepartureTariff(rentalId: string): Promise<DepartureTariff> {
  const { data, error } = await getSupabase().rpc('get_departure_tariff', { p_rental_id: rentalId });
  if (error) throw error;
  const j = data as { category: string | null; coefficient: number; sha256: string; locked: boolean; visible?: boolean; rows: Record<string, unknown>[] };
  return {
    category: j.category ?? null, coefficient: num(j.coefficient), sha256: j.sha256, locked: j.locked === true, visible: j.visible !== false,
    rows: (j.rows ?? []).map((r) => ({ zone: r.zone_group as ZoneGroup, family: r.family as Family, severity: r.severity as Severity, base: num(r.base), amount: num(r.amount) })),
  };
}

/** Ce que l'inspection contrôle : les NOMS des équipements actifs et essentiels (aucun prix), pour tous les membres. */
export type InspectionEquipment = { key: string; label: string | null; category: EquipmentCategory; quantity: number };
/** Avec `rentalId`, s'y ajoutent les accessoires loués de cette location (avec leur quantité). */
export async function listInspectionEquipment(agencyId: string, rentalId?: string | null): Promise<InspectionEquipment[]> {
  const { data, error } = await getSupabase().rpc('list_inspection_equipment', { p_agency_id: agencyId, p_rental_id: rentalId ?? null });
  if (error) throw error;
  return ((data ?? []) as Record<string, unknown>[]).map((r) => ({ key: r.key as string, label: (r.label as string | null) ?? null, category: r.category as EquipmentCategory, quantity: Math.max(1, num(r.quantity)) }));
}
