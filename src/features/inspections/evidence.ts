// Preuves photo de l'inspection v2 : compression, empreinte SHA-256, envoi en AJOUT SEULEMENT, contrôle par le serveur.
// Aucune importation depuis la galerie : seules les photos prises par la caméra de l'app passent ici.
import * as Crypto from 'expo-crypto';
import { File } from 'expo-file-system';
import * as ImageManipulator from 'expo-image-manipulator';

import { getSupabase } from '@/lib/supabase';

import { ANGLE_OF_FACE, FACE_OF_ANGLE, type Face } from '../../../supabase/functions/_shared/inspection-v2';

export const EVIDENCE_BUCKET = 'inspection-evidence';

export type EvidenceKind = 'face' | 'interior' | 'closeup';
/** Faces/roues/intérieur : 2048 px q0,78 (≈ 450 Ko). Gros plan demandé par l'app sur un dommage : 3000 px. */
export const COMPRESSION: Record<EvidenceKind, { width: number; quality: number }> = {
  face: { width: 2048, quality: 0.78 },
  interior: { width: 2048, quality: 0.78 },
  closeup: { width: 3000, quality: 0.78 },
};

export const evidencePath = (agencyId: string, inspectionId: string, sha256: string): string => `${agencyId}/${inspectionId}/${sha256}.jpg`;
export const toHex = (buffer: ArrayBuffer): string => Array.from(new Uint8Array(buffer), (b) => b.toString(16).padStart(2, '0')).join('');

export type PreparedEvidence = { uri: string; sha256: string; width: number; height: number; bytes: number; deviceTime: string };

/** Réduit la photo, calcule son SHA-256 (sur les octets EXACTS qui seront envoyés) et retourne ses métadonnées. */
export async function prepareEvidence(sourceUri: string, kind: EvidenceKind): Promise<PreparedEvidence> {
  const { width: maxWidth, quality } = COMPRESSION[kind];
  const out = await ImageManipulator.manipulateAsync(sourceUri, [{ resize: { width: maxWidth } }], { compress: quality, format: ImageManipulator.SaveFormat.JPEG });
  const data = await new File(out.uri).arrayBuffer();
  const sha256 = toHex(await Crypto.digest(Crypto.CryptoDigestAlgorithm.SHA256, data));
  return { uri: out.uri, sha256, width: out.width, height: out.height, bytes: data.byteLength, deviceTime: new Date().toISOString() };
}

export type EvidenceVerdict = {
  photoId: string;
  validation: 'valide' | 'refusee' | 'non_verifiee';
  reasons: string[];
  detectedFace: Face | null;
  aiAvailable: boolean;
};

type RegisterInput = { agencyId: string; inspectionId: string; angle: string; kind: EvidenceKind; seq: number; prepared: PreparedEvidence };

/** Envoie le fichier (nom = empreinte, jamais écrasé) puis enregistre la ligne. Un renvoi du même fichier est sans effet. */
export async function uploadEvidence(input: RegisterInput): Promise<string> {
  const supabase = getSupabase();
  const { agencyId, inspectionId, angle, kind, seq, prepared } = input;
  const path = evidencePath(agencyId, inspectionId, prepared.sha256);
  const data = await new File(prepared.uri).arrayBuffer();
  const { error: uploadError } = await supabase.storage.from(EVIDENCE_BUCKET).upload(path, data, { contentType: 'image/jpeg', upsert: false });
  if (uploadError && !/already exists|Duplicate/i.test(uploadError.message)) throw uploadError;

  const { data: row, error } = await supabase
    .from('inspection_photos')
    .insert({
      inspection_id: inspectionId, agency_id: agencyId, angle, kind, seq, url: path, storage_bucket: EVIDENCE_BUCKET, sha256: prepared.sha256,
      device_time: prepared.deviceTime, width: prepared.width, height: prepared.height, bytes: prepared.bytes,
    })
    .select('id')
    .single();
  if (error) {
    // Même fichier déjà enregistré (renvoi après coupure réseau) : on retrouve la ligne existante.
    const { data: existing } = await supabase.from('inspection_photos').select('id').eq('inspection_id', inspectionId).eq('sha256', prepared.sha256).maybeSingle();
    if (existing) return (existing as { id: string }).id;
    throw error;
  }
  return (row as { id: string }).id;
}

/** Demande au serveur de contrôler la photo. Sans IA (ou erreur) : `non_verifiee`, l'app passe en mode manuel pour cette photo. */
export async function validateEvidence(photoId: string): Promise<EvidenceVerdict> {
  try {
    const { data, error } = await getSupabase().functions.invoke('validate-photo', { body: { photoId } });
    if (error || !data || (data as { ok?: boolean }).ok !== true) return { photoId, validation: 'non_verifiee', reasons: [], detectedFace: null, aiAvailable: false };
    const d = data as { validation: 'valide' | 'refusee'; reasons: string[]; detectedFace: string | null };
    const detectedFace = d.detectedFace && d.detectedFace in ANGLE_OF_FACE ? (d.detectedFace as Face) : d.detectedFace && FACE_OF_ANGLE[d.detectedFace] ? FACE_OF_ANGLE[d.detectedFace] : null;
    return { photoId, validation: d.validation, reasons: d.reasons ?? [], detectedFace, aiAvailable: true };
  } catch {
    return { photoId, validation: 'non_verifiee', reasons: [], detectedFace: null, aiAvailable: false };
  }
}
