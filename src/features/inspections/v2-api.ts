// Inspection v2 : création, lecture et analyse. Les écritures de preuves sont dans `evidence.ts`.
import { getSupabase } from '@/lib/supabase';

import type { BBox } from '../../../supabase/functions/_shared/inspection-v2';

import { parseBox } from './finding-box';
import type { PhotoV2 } from './photo-progress';

export type { PhotoV2 } from './photo-progress';

export type InspectionV2Type = 'depart' | 'retour' | 'reference';
export type InspectionV2 = { id: string; agencyId: string; vehicleId: string; rentalId: string | null; type: InspectionV2Type; etat: 'brouillon' | 'analysee' | 'signee'; manual: boolean; plateOverride: boolean };

type Row = { id: string; agency_id: string; vehicle_id: string; rental_id: string | null; type: InspectionV2Type; etat: InspectionV2['etat']; manual: boolean; plate_override?: boolean };
const fromRow = (r: Row): InspectionV2 => ({ id: r.id, agencyId: r.agency_id, vehicleId: r.vehicle_id, rentalId: r.rental_id, type: r.type, etat: r.etat, manual: r.manual, plateOverride: r.plate_override === true });

/** Reprend le brouillon en cours de cette location/voiture, sinon en crée un (heure et employé fixés par le serveur). */
export async function startInspectionV2(input: { agencyId: string; vehicleId: string; rentalId: string | null; type: InspectionV2Type; position?: { latitude: number; longitude: number; accuracy: number | null } | null; device?: Record<string, unknown> }): Promise<InspectionV2> {
  const supabase = getSupabase();
  let query = supabase.from('inspections').select('id, agency_id, vehicle_id, rental_id, type, etat, manual, plate_override, version, skipped');
  if (input.rentalId) {
    // Une seule inspection de départ (ou de référence) par location : on reprend celle qui existe, quel que soit son état.
    query = query.eq('rental_id', input.rentalId).in('type', input.type === 'retour' ? ['retour'] : ['depart', 'reference']);
  } else {
    query = query.eq('version', 2).eq('etat', 'brouillon').eq('type', input.type).eq('vehicle_id', input.vehicleId).is('rental_id', null);
  }
  const { data: existing } = await query.order('created_at', { ascending: false }).limit(1).maybeSingle();
  // Une ancienne inspection (version 1) simplement « passée » n'est pas une vraie inspection : on en démarre une nouvelle. Une ancienne inspection réellement faite reste intacte.
  const old = existing as { version: number; skipped?: boolean } | null;
  if (old && old.version !== 2 && old.skipped !== true) throw new Error('inspection_exists_v1');
  if (existing && (existing as { version: number }).version === 2) {
    // Une inspection « passée » qu'on décide finalement de faire redevient une inspection à faire (la raison reste au journal).
    if ((existing as { skipped?: boolean }).skipped) await supabase.from('inspections').update({ skipped: false }).eq('id', (existing as Row).id);
    return fromRow(existing as Row);
  }
  const { data, error } = await supabase
    .from('inspections')
    .insert({
      agency_id: input.agencyId, vehicle_id: input.vehicleId, rental_id: input.rentalId, type: input.type, version: 2, statut: 'en_cours',
      device_started_at: new Date().toISOString(), device_info: input.device ?? null,
      latitude: input.position?.latitude ?? null, longitude: input.position?.longitude ?? null, position_accuracy: input.position?.accuracy ?? null,
    })
    .select('id, agency_id, vehicle_id, rental_id, type, etat, manual, plate_override')
    .single();
  if (error) throw error;
  return fromRow(data as Row);
}

export async function listPhotosV2(inspectionId: string): Promise<PhotoV2[]> {
  const { data, error } = await getSupabase().from('inspection_v2_photos').select('id, angle, kind, seq, validation, detected_face, reject_reason, plate_read, plate_check, read_odometer, read_fuel_eighths, read_cleanliness, detected_interior').eq('inspection_id', inspectionId).order('server_time');
  if (error) throw error;
  return (data ?? []).map((r: Record<string, unknown>) => ({ id: r.id as string, angle: r.angle as string, kind: r.kind as string, seq: r.seq as number, validation: r.validation as PhotoV2['validation'], detectedFace: (r.detected_face as string | null) ?? null, rejectReason: (r.reject_reason as string | null) ?? null, plateRead: (r.plate_read as string | null) ?? null, plateCheck: (r.plate_check as PhotoV2['plateCheck']) ?? null, readOdometer: (r.read_odometer as number | null) ?? null, readFuel: (r.read_fuel_eighths as number | null) ?? null, readCleanliness: (r.read_cleanliness as PhotoV2['readCleanliness']) ?? null, detectedInterior: (r.detected_interior as string | null) ?? null }));
}

/** Plaque de la voiture de la location (pour dire « la plaque lue ne correspond pas à … »). */
export async function getVehiclePlate(vehicleId: string): Promise<string | null> {
  const { data } = await getSupabase().from('vehicles').select('immatriculation').eq('id', vehicleId).maybeSingle();
  return (data as { immatriculation?: string } | null)?.immatriculation ?? null;
}

/** Un membre de l'agence confirme que c'est bien la bonne voiture malgré l'alerte de plaque (tracé au journal d'activité). */
export async function confirmPlateOverride(inspectionId: string): Promise<void> {
  const { error } = await getSupabase().rpc('confirm_plate_override', { p_inspection_id: inspectionId });
  if (error) throw error;
}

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
    if (error) {
      // Réponse d'erreur du serveur (fonction absente, plantée…) ≠ pas de réseau : le code HTTP permet de comprendre la cause.
      const status = (error as { context?: { status?: number } }).context?.status;
      return { ok: false, error: typeof status === 'number' ? `http_${status}` : 'network' };
    }
    const d = data as { ok?: boolean; error?: string; costUsd?: number | null };
    return { ok: d.ok === true, error: d.error, costUsd: d.costUsd ?? null };
  } catch {
    return { ok: false, error: 'network' };
  }
}

export type FindingV2 = { id: string; zone: string; type: string; gravite: 'leger' | 'modere' | 'grave'; confidence: number; toVerify: boolean; photoId: string | null; matchesDamageId: string | null; closeupPhotoId: string | null; manual: boolean; decision: 'propose' | 'confirme' | 'ecarte'; bbox: BBox | null };
/** Photo d'un dommage (lien signé temporaire) avec ses dimensions, pour dessiner le cadre au bon endroit. */
export async function loadFindingPhoto(photoId: string): Promise<{ url: string; width: number; height: number } | null> {
  const supabase = getSupabase();
  const { data } = await supabase.from('inspection_v2_photos').select('url, storage_bucket, width, height').eq('id', photoId).maybeSingle();
  const photo = data as { url: string; storage_bucket: string; width: number | null; height: number | null } | null;
  if (!photo) return null;
  const signed = (await supabase.storage.from(photo.storage_bucket).createSignedUrl(photo.url, 900)).data?.signedUrl;
  return signed ? { url: signed, width: photo.width ?? 4, height: photo.height ?? 3 } : null;
}

export type VehicleDamageV2 = { id: string; zone: string; type: string; gravite: string; source: string; attribution: string };

export async function listFindings(inspectionId: string): Promise<FindingV2[]> {
  const { data, error } = await getSupabase().from('inspection_findings').select('id, zone, type, gravite, confidence, to_verify, photo_id, matches_damage_id, closeup_photo_id, manual, decision, bbox').eq('inspection_id', inspectionId).order('confidence', { ascending: false });
  if (error) throw error;
  return (data ?? []).map((r: Record<string, unknown>) => ({ id: r.id as string, zone: r.zone as string, type: r.type as string, gravite: r.gravite as FindingV2['gravite'], confidence: Number(r.confidence), toVerify: r.to_verify as boolean, photoId: (r.photo_id as string | null) ?? null, matchesDamageId: (r.matches_damage_id as string | null) ?? null, closeupPhotoId: (r.closeup_photo_id as string | null) ?? null, manual: r.manual === true, decision: r.decision as FindingV2['decision'], bbox: parseBox(r.bbox) }));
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

/** Ajoute un dommage à la main (zone touchée sur la carte, type, gravité). Marqué « manuel » ; le gros plan reste obligatoire. */
export async function addManualFinding(inspectionId: string, zone: string, type: string, gravite: 'leger' | 'modere' | 'grave'): Promise<string> {
  const { data, error } = await getSupabase().rpc('add_manual_finding', { p_inspection_id: inspectionId, p_zone: zone, p_type: type, p_gravite: gravite });
  if (error) throw error;
  return data as string;
}

/** La gravité proposée par l'IA peut être corrigée par la personne (la détection elle-même ne change pas). */
export async function updateFindingSeverity(id: string, gravite: 'leger' | 'modere' | 'grave'): Promise<void> {
  const { error } = await getSupabase().from('inspection_findings').update({ gravite }).eq('id', id);
  if (error) throw error;
}

/** La location d'une inspection (pour afficher aussi les accessoires loués dans la liste à contrôler). */
/** Location et voiture de l'inspection (pour rouvrir un écran de prise de vue sur UNE photo à refaire). */
export async function inspectionContext(inspectionId: string): Promise<{ rentalId: string | null; vehicleId: string } | null> {
  const { data, error } = await getSupabase().from('inspections').select('rental_id, vehicle_id').eq('id', inspectionId).maybeSingle();
  if (error) throw error;
  const row = data as { rental_id: string | null; vehicle_id: string } | null;
  return row ? { rentalId: row.rental_id, vehicleId: row.vehicle_id } : null;
}

/** Équipements constatés à l'inspection de départ de la location (clé → 'present' | 'missing'), ou null si le départ n'en a rien relevé. */
export async function departureEquipment(rentalId: string): Promise<Record<string, string> | null> {
  const { data, error } = await getSupabase().from('inspections').select('equipment').eq('rental_id', rentalId).in('type', ['depart', 'reference']).not('equipment', 'is', null).order('created_at', { ascending: false }).limit(1).maybeSingle();
  if (error) throw error;
  const equipment = (data as { equipment: unknown } | null)?.equipment;
  return equipment && typeof equipment === 'object' && !Array.isArray(equipment) ? (equipment as Record<string, string>) : null;
}

export type InspectionSummary = { version: number; kilometrage: number | null; fuelEighths: number | null; cleanlinessInterior: string | null };
/** Version et relevés d'une inspection (pour choisir le bon écran de rapport : v1 = ancienne table de dommages, v2 = analyse IA et constats). */
export async function inspectionSummary(inspectionId: string): Promise<InspectionSummary | null> {
  const { data, error } = await getSupabase().from('inspections').select('version, kilometrage, fuel_eighths, cleanliness_interior').eq('id', inspectionId).maybeSingle();
  if (error) throw error;
  const r = data as { version: number | null; kilometrage: number | null; fuel_eighths: number | null; cleanliness_interior: string | null } | null;
  return r ? { version: r.version ?? 1, kilometrage: r.kilometrage, fuelEighths: r.fuel_eighths, cleanlinessInterior: r.cleanliness_interior } : null;
}

export async function inspectionRentalId(inspectionId: string): Promise<string | null> {
  const { data, error } = await getSupabase().from('inspections').select('rental_id').eq('id', inspectionId).maybeSingle();
  if (error) throw error;
  return ((data as { rental_id: string | null } | null)?.rental_id) ?? null;
}
