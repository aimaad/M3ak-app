// Accès serveur du parcours de départ : inspection de la location, saut tracé, signature de l'état, caution reçue, dates de documents.
import { getSupabase } from '@/lib/supabase';

import type { InspectionState, SkipReason } from './flow';

export type DepartInspection = {
  id: string;
  version: number;
  type: 'depart' | 'reference' | 'retour';
  etat: 'brouillon' | 'analysee' | 'signee' | null;
  statut: string;
  skipped: boolean;
  skipReasonCode: SkipReason | null;
  skipReasonText: string | null;
  skippedByName: string | null;
  skippedAt: string | null;
  kilometrage: number | null;
  fuelEighths: number | null;
  hasDashboardPhoto: boolean;
  equipment: Record<string, string> | null;
  cleanlinessInterior: string | null;
  cleanlinessExterior: string | null;
  smokeOdor: boolean | null;
};

/** L'inspection de départ (ou de référence) de la location, quelle que soit sa version ; null s'il n'y en a pas encore. */
export const loadDepartInspection = (rentalId: string) => loadInspectionOfRental(rentalId, ['depart', 'reference']);
/** L'inspection de retour de la location ; null s'il n'y en a pas encore. */
export const loadRetourInspection = (rentalId: string) => loadInspectionOfRental(rentalId, ['retour']);

async function loadInspectionOfRental(rentalId: string, types: string[]): Promise<DepartInspection | null> {
  const supabase = getSupabase();
  const { data, error } = await supabase
    .from('inspections')
    .select('id, version, type, etat, statut, skipped, skip_reason_code, skip_reason_text, skipped_by, skipped_at, kilometrage, fuel_eighths, equipment, cleanliness_interior, cleanliness_exterior, smoke_odor')
    .eq('rental_id', rentalId)
    .in('type', types)
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) throw error;
  if (!data) return null;
  const r = data as Record<string, unknown>;
  let hasDashboardPhoto = false;
  if (r.version === 2) {
    const { data: photo } = await supabase.from('inspection_v2_photos').select('id').eq('inspection_id', r.id as string).eq('angle', 'tableau_de_bord').neq('validation', 'refusee').limit(1);
    hasDashboardPhoto = (photo ?? []).length > 0;
  }
  let skippedByName: string | null = null;
  if (r.skipped && r.skipped_by) {
    const { data: member } = await supabase.from('agency_members').select('nom_complet').eq('user_id', r.skipped_by as string).limit(1).maybeSingle();
    skippedByName = (member as { nom_complet: string | null } | null)?.nom_complet ?? null;
  }
  return {
    id: r.id as string, version: r.version as number, type: r.type as DepartInspection['type'], etat: (r.etat as DepartInspection['etat']) ?? null, statut: r.statut as string,
    skipped: r.skipped === true, skipReasonCode: (r.skip_reason_code as SkipReason | null) ?? null, skipReasonText: (r.skip_reason_text as string | null) ?? null,
    skippedByName, skippedAt: (r.skipped_at as string | null) ?? null, kilometrage: (r.kilometrage as number | null) ?? null, fuelEighths: (r.fuel_eighths as number | null) ?? null, hasDashboardPhoto,
    equipment: (r.equipment as Record<string, string> | null) ?? null, cleanlinessInterior: (r.cleanliness_interior as string | null) ?? null,
    cleanlinessExterior: (r.cleanliness_exterior as string | null) ?? null, smokeOdor: (r.smoke_odor as boolean | null) ?? null,
  };
}

/** Traduit la ligne en état d'écran. Une ancienne inspection (version 1) terminée compte comme validée ; une ancienne inspection ignorée n'a pas de raison. */
export function toInspectionState(row: DepartInspection | null): InspectionState {
  if (!row) return { kind: 'none' };
  if (row.skipped) return { kind: 'skipped', hasReason: row.skipReasonCode !== null, hasKm: row.kilometrage !== null, hasFuel: row.fuelEighths !== null, hasDashboardPhoto: row.hasDashboardPhoto };
  if (row.version === 1) return row.statut === 'terminee' || row.statut === 'validee' ? { kind: 'validated' } : { kind: 'draft' };
  if (row.etat === 'signee') return { kind: 'signed' };
  if (row.etat === 'analysee') return { kind: 'validated' };
  return { kind: 'draft' };
}

/** Première inspection de la voiture ? (aucune inspection, ancienne ou nouvelle, et aucun dommage connu) */
export async function vehicleInspectionStats(vehicleId: string): Promise<{ inspectionCount: number; damageCount: number }> {
  const supabase = getSupabase();
  const [insp, dmg] = await Promise.all([
    supabase.from('inspections').select('id', { count: 'exact', head: true }).eq('vehicle_id', vehicleId).neq('skipped', true),
    supabase.from('vehicle_damages').select('id', { count: 'exact', head: true }).eq('vehicle_id', vehicleId).eq('statut', 'actif'),
  ]);
  return { inspectionCount: insp.count ?? 0, damageCount: dmg.count ?? 0 };
}

export async function skipInspection(rentalId: string, reason: SkipReason, text: string, type: 'depart' | 'retour' = 'depart'): Promise<string> {
  const { data, error } = await getSupabase().rpc('skip_inspection', { p_rental_id: rentalId, p_type: type, p_reason_code: reason, p_reason_text: text.trim() || null });
  if (error) throw error;
  return data as string;
}

/** Même quand l'inspection est passée : le kilométrage (et le carburant) sont relevés. */
export async function saveSkipReadings(inspectionId: string, kilometrage: number, fuelEighths: number | null): Promise<void> {
  const { error } = await getSupabase().from('inspections').update({ kilometrage, fuel_eighths: fuelEighths }).eq('id', inspectionId);
  if (error) throw error;
}

/** Le client signe la carte des dommages (même signature que le contrat) : l'état est verrouillé, l'heure vient du serveur. */
export async function signInspection(inspectionId: string, signaturePath: string, signatureSha256: string): Promise<void> {
  const { error } = await getSupabase().rpc('sign_inspection', { p_inspection_id: inspectionId, p_signature_path: signaturePath, p_signature_sha256: signatureSha256 });
  if (error) throw error;
}

export async function getDepositReceived(rentalId: string): Promise<{ received: boolean; receivedAt: string | null }> {
  const { data } = await getSupabase().from('deposits').select('received_at').eq('rental_id', rentalId).maybeSingle();
  const at = (data as { received_at: string | null } | null)?.received_at ?? null;
  return { received: at !== null, receivedAt: at };
}

export async function setDepositReceived(rentalId: string, received: boolean): Promise<void> {
  const { error } = await getSupabase().rpc('set_deposit_received', { p_rental_id: rentalId, p_received: received });
  if (error) throw error;
}

/** « Saisir la date » : corrige seulement la date d'expiration d'un document (la vérification humaine reste à refaire si elle change). */
export async function setDocumentExpiry(documentId: string, isoDate: string): Promise<void> {
  const { error } = await getSupabase().from('customer_documents').update({ expires_at: isoDate }).eq('id', documentId);
  if (error) throw error;
}

export type DamageLine = { zone: string; type: string; gravite: string };

/** Dommages à inscrire au contrat : ceux déjà connus de la voiture + ceux confirmés à cette inspection (la carte que le client signe). */
export async function listDamageMapLines(inspectionId: string, vehicleId: string): Promise<DamageLine[]> {
  const supabase = getSupabase();
  const [known, found] = await Promise.all([
    supabase.from('vehicle_damages').select('zone, type, gravite').eq('vehicle_id', vehicleId).eq('statut', 'actif'),
    supabase.from('inspection_findings').select('zone, type, gravite').eq('inspection_id', inspectionId).eq('decision', 'confirme'),
  ]);
  const seen = new Set<string>();
  const lines: DamageLine[] = [];
  for (const row of [...((known.data ?? []) as DamageLine[]), ...((found.data ?? []) as DamageLine[])]) {
    const key = `${row.zone}:${row.type}`;
    if (!seen.has(key)) { seen.add(key); lines.push(row); }
  }
  return lines;
}
