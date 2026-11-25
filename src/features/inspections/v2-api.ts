// Inspection v2 : création, lecture et analyse. Les écritures de preuves sont dans `evidence.ts`.
import { getSupabase } from '@/lib/supabase';

import type { Face } from '../../../supabase/functions/_shared/inspection-v2';
import { FACE_OF_ANGLE } from '../../../supabase/functions/_shared/inspection-v2';
import { emptyProgress, type TourProgress } from './tour-guidance';

export type InspectionV2Type = 'depart' | 'retour' | 'reference';
export type InspectionV2 = { id: string; agencyId: string; vehicleId: string; rentalId: string | null; type: InspectionV2Type; etat: 'brouillon' | 'analysee' | 'signee'; manual: boolean };
export type PhotoV2 = { id: string; angle: string; kind: string; seq: number; validation: 'non_verifiee' | 'valide' | 'refusee'; detectedFace: string | null; rejectReason: string | null };

type Row = { id: string; agency_id: string; vehicle_id: string; rental_id: string | null; type: InspectionV2Type; etat: InspectionV2['etat']; manual: boolean };
const fromRow = (r: Row): InspectionV2 => ({ id: r.id, agencyId: r.agency_id, vehicleId: r.vehicle_id, rentalId: r.rental_id, type: r.type, etat: r.etat, manual: r.manual });

/** Reprend le brouillon en cours de cette location/voiture, sinon en crée un (heure et employé fixés par le serveur). */
export async function startInspectionV2(input: { agencyId: string; vehicleId: string; rentalId: string | null; type: InspectionV2Type; position?: { latitude: number; longitude: number; accuracy: number | null } | null; device?: Record<string, unknown> }): Promise<InspectionV2> {
  const supabase = getSupabase();
  let query = supabase.from('inspections').select('id, agency_id, vehicle_id, rental_id, type, etat, manual').eq('version', 2).eq('etat', 'brouillon').eq('type', input.type).eq('vehicle_id', input.vehicleId);
  query = input.rentalId ? query.eq('rental_id', input.rentalId) : query.is('rental_id', null);
  const { data: existing } = await query.order('created_at', { ascending: false }).limit(1).maybeSingle();
  if (existing) return fromRow(existing as Row);
  const { data, error } = await supabase
    .from('inspections')
    .insert({
      agency_id: input.agencyId, vehicle_id: input.vehicleId, rental_id: input.rentalId, type: input.type, version: 2, statut: 'en_cours',
      device_started_at: new Date().toISOString(), device_info: input.device ?? null,
      latitude: input.position?.latitude ?? null, longitude: input.position?.longitude ?? null, position_accuracy: input.position?.accuracy ?? null,
    })
    .select('id, agency_id, vehicle_id, rental_id, type, etat, manual')
    .single();
  if (error) throw error;
  return fromRow(data as Row);
}

export async function listPhotosV2(inspectionId: string): Promise<PhotoV2[]> {
  const { data, error } = await getSupabase().from('inspection_photos').select('id, angle, kind, seq, validation, detected_face, reject_reason').eq('inspection_id', inspectionId).order('server_time');
  if (error) throw error;
  return (data ?? []).map((r: Record<string, unknown>) => ({ id: r.id as string, angle: r.angle as string, kind: r.kind as string, seq: r.seq as number, validation: r.validation as PhotoV2['validation'], detectedFace: (r.detected_face as string | null) ?? null, rejectReason: (r.reject_reason as string | null) ?? null }));
}

/** Avancement du tour : nombre de photos validées par face (les photos refusées ne comptent pas). */
export function progressFromPhotos(photos: PhotoV2[]): TourProgress {
  const progress = emptyProgress();
  for (const p of photos) {
    const face = FACE_OF_ANGLE[p.angle] as Face | undefined;
    if (face && p.kind === 'face' && p.validation === 'valide') progress[face] += 1;
  }
  return progress;
}

/** Prochain numéro de photo pour un angle (les numéros ne se réutilisent jamais : les refusées restent comme preuve). */
export const nextSeq = (photos: PhotoV2[], angle: string): number => photos.filter((p) => p.angle === angle).reduce((m, p) => Math.max(m, p.seq), 0) + 1;

export async function setManualMode(inspectionId: string): Promise<void> {
  await getSupabase().from('inspections').update({ manual: true }).eq('id', inspectionId);
}

export async function saveReadings(inspectionId: string, input: { kilometrage: number | null; fuelEighths: number | null; equipment?: Record<string, unknown> | null; cleanlinessInterior?: string | null; cleanlinessExterior?: string | null; smokeOdor?: boolean | null; warningLights?: string[] }): Promise<void> {
  const { error } = await getSupabase().from('inspections').update({
    kilometrage: input.kilometrage, fuel_eighths: input.fuelEighths, equipment: input.equipment ?? null,
    cleanliness_interior: input.cleanlinessInterior ?? null, cleanliness_exterior: input.cleanlinessExterior ?? null, smoke_odor: input.smokeOdor ?? null, warning_lights: input.warningLights ?? null,
  }).eq('id', inspectionId);
  if (error) throw error;
}

export type AnalysisOutcome = { ok: boolean; error?: string; costUsd?: number | null };
export async function analyseInspection(inspectionId: string): Promise<AnalysisOutcome> {
  try {
    const { data, error } = await getSupabase().functions.invoke('inspect-vehicle', { body: { inspectionId } });
    if (error) return { ok: false, error: 'network' };
    const d = data as { ok?: boolean; error?: string; costUsd?: number | null };
    return { ok: d.ok === true, error: d.error, costUsd: d.costUsd ?? null };
  } catch {
    return { ok: false, error: 'network' };
  }
}

export type FindingV2 = { id: string; zone: string; type: string; gravite: 'leger' | 'modere' | 'grave'; confidence: number; toVerify: boolean; photoId: string | null; matchesDamageId: string | null; decision: 'propose' | 'confirme' | 'ecarte' };
export type VehicleDamageV2 = { id: string; zone: string; type: string; gravite: string; source: string; attribution: string };

export async function listFindings(inspectionId: string): Promise<FindingV2[]> {
  const { data, error } = await getSupabase().from('inspection_findings').select('id, zone, type, gravite, confidence, to_verify, photo_id, matches_damage_id, decision').eq('inspection_id', inspectionId).order('confidence', { ascending: false });
  if (error) throw error;
  return (data ?? []).map((r: Record<string, unknown>) => ({ id: r.id as string, zone: r.zone as string, type: r.type as string, gravite: r.gravite as FindingV2['gravite'], confidence: Number(r.confidence), toVerify: r.to_verify as boolean, photoId: (r.photo_id as string | null) ?? null, matchesDamageId: (r.matches_damage_id as string | null) ?? null, decision: r.decision as FindingV2['decision'] }));
}

/** L'humain décide : confirmer, ou écarter avec une raison (obligatoire côté serveur). */
export async function decideFinding(id: string, decision: 'confirme' | 'ecarte', reason?: string): Promise<void> {
  const { error } = await getSupabase().from('inspection_findings').update({ decision, decision_reason: reason ?? null }).eq('id', id);
  if (error) throw error;
}

export async function listVehicleDamages(vehicleId: string): Promise<VehicleDamageV2[]> {
  const { data, error } = await getSupabase().from('vehicle_damages').select('id, zone, type, gravite, source, attribution').eq('vehicle_id', vehicleId).eq('statut', 'actif');
  if (error) throw error;
  return (data ?? []) as VehicleDamageV2[];
}

export async function validateState(inspectionId: string): Promise<number> {
  const { data, error } = await getSupabase().rpc('validate_inspection_state', { p_inspection_id: inspectionId });
  if (error) throw error;
  return Number(data ?? 0);
}

export async function getInspectionReadings(inspectionId: string): Promise<{ kilometrage: number | null; fuelEighths: number | null; plateMatch: boolean | null; manual: boolean }> {
  const { data, error } = await getSupabase().from('inspections').select('kilometrage, fuel_eighths, plate_match, manual').eq('id', inspectionId).single();
  if (error) throw error;
  const r = data as Record<string, unknown>;
  return { kilometrage: (r.kilometrage as number | null) ?? null, fuelEighths: (r.fuel_eighths as number | null) ?? null, plateMatch: (r.plate_match as boolean | null) ?? null, manual: r.manual as boolean };
}
