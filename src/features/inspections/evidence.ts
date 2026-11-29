// Preuves photo de l'inspection v2 : compression, empreinte SHA-256, envoi en AJOUT SEULEMENT, contrôle par le serveur.
// Aucune importation depuis la galerie : seules les photos prises par la caméra de l'app passent ici.
import * as Crypto from 'expo-crypto';
import { File } from 'expo-file-system';
import * as ImageManipulator from 'expo-image-manipulator';

import { getSupabase } from '@/lib/supabase';

import { diagnoseResponse, modelOf, type AiDiagnosis } from './ai-diagnosis';

import { ANGLE_OF_FACE, FACE_OF_ANGLE, type Face } from '../../../supabase/functions/_shared/inspection-v2';

export const EVIDENCE_BUCKET = 'inspection-evidence';

export type EvidenceKind = 'face' | 'interior' | 'closeup';
/** Faces/roues : 2048 px q0,78 (≈ 450 Ko). Intérieur : 1600 px q0,75 (≈ 250 Ko : plus rapide à envoyer, le compteur reste lisible). Gros plan sur un dommage : 2200 px q0,75 (3000 px était trop lourd à envoyer en connexion moyenne). */
export const COMPRESSION: Record<EvidenceKind, { width: number; quality: number }> = {
  face: { width: 2048, quality: 0.78 },
  interior: { width: 1600, quality: 0.75 },
  closeup: { width: 2200, quality: 0.75 },
};

export const evidencePath = (agencyId: string, inspectionId: string, sha256: string): string => `${agencyId}/${inspectionId}/${sha256}.jpg`;
export const toHex = (buffer: ArrayBuffer): string => Array.from(new Uint8Array(buffer), (b) => b.toString(16).padStart(2, '0')).join('');

/** `meta` : mesures faites sur le téléphone (netteté, luminosité, prise forcée) — contexte seulement. */
export type CaptureMeta = Record<string, string | number | boolean>;
export type PreparedEvidence = { uri: string; sha256: string; width: number; height: number; bytes: number; deviceTime: string; meta?: CaptureMeta | null };

/** Réduit la photo, calcule son SHA-256 (sur les octets EXACTS qui seront envoyés) et retourne ses métadonnées. */
export async function prepareEvidence(sourceUri: string, kind: EvidenceKind, override?: { resize: { width: number } | { height: number } | null; quality: number; meta?: CaptureMeta | null }): Promise<PreparedEvidence> {
  const { width: maxWidth, quality } = COMPRESSION[kind];
  // `override` : prise de vue en direct (1080 px max, JPEG 85 %, jamais d'agrandissement) ; sinon réglage par défaut du type de photo.
  const actions = override ? (override.resize ? [{ resize: override.resize }] : []) : [{ resize: { width: maxWidth } }];
  const out = await ImageManipulator.manipulateAsync(sourceUri, actions, { compress: override ? override.quality : quality, format: ImageManipulator.SaveFormat.JPEG });
  const data = await new File(out.uri).arrayBuffer();
  const sha256 = toHex(await Crypto.digest(Crypto.CryptoDigestAlgorithm.SHA256, data));
  return { uri: out.uri, sha256, width: out.width, height: out.height, bytes: data.byteLength, deviceTime: new Date().toISOString(), meta: override?.meta ?? null };
}

export type EvidenceVerdict = {
  photoId: string;
  validation: 'valide' | 'refusee' | 'non_verifiee';
  reasons: string[];
  detectedFace: Face | null;
  aiAvailable: boolean;
  /** Vrai si le contrôle n'a pas pu avoir lieu à cause du réseau : à refaire plus tard (≠ IA indisponible, décision définitive). */
  retry: boolean;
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
    .from('inspection_v2_photos')
    .insert({
      inspection_id: inspectionId, agency_id: agencyId, angle, kind, seq, url: path, storage_bucket: EVIDENCE_BUCKET, sha256: prepared.sha256,
      device_time: prepared.deviceTime, width: prepared.width, height: prepared.height, bytes: prepared.bytes, capture_meta: prepared.meta ?? null,
    })
    .select('id')
    .single();
  if (error) {
    // Même fichier déjà enregistré (renvoi après coupure réseau) : on retrouve la ligne existante.
    const { data: existing } = await supabase.from('inspection_v2_photos').select('id').eq('inspection_id', inspectionId).eq('sha256', prepared.sha256).maybeSingle();
    if (existing) return (existing as { id: string }).id;
    throw error;
  }
  return (row as { id: string }).id;
}

/** Demande au serveur de contrôler la photo. Sans IA (ou erreur) : `non_verifiee`, l'app passe en mode manuel pour cette photo. */
export async function validateEvidence(photoId: string): Promise<EvidenceVerdict> {
  try {
    const { data, error } = await getSupabase().functions.invoke('validate-photo', { body: { photoId } });
    if (error) return { photoId, validation: 'non_verifiee', reasons: [], detectedFace: null, aiAvailable: false, retry: true };
    if (!data || (data as { ok?: boolean }).ok !== true) {
      const code = (data as { error?: string } | null)?.error;
      return { photoId, validation: 'non_verifiee', reasons: [], detectedFace: null, aiAvailable: false, retry: code === 'ai_busy' || code === 'file_missing' };
    }
    const d = data as { validation: 'valide' | 'refusee'; reasons: string[]; detectedFace: string | null };
    const detectedFace = d.detectedFace && d.detectedFace in ANGLE_OF_FACE ? (d.detectedFace as Face) : d.detectedFace && FACE_OF_ANGLE[d.detectedFace] ? FACE_OF_ANGLE[d.detectedFace] : null;
    return { photoId, validation: d.validation, reasons: d.reasons ?? [], detectedFace, aiAvailable: true, retry: false };
  } catch {
    return { photoId, validation: 'non_verifiee', reasons: [], detectedFace: null, aiAvailable: false, retry: true };
  }
}

/** Relance le contrôle d'une photo et dit POURQUOI l'IA n'a pas pu la reconnaître (clé absente, analyse désactivée, fonction non déployée…). */
export async function diagnoseAi(photoId: string): Promise<{ cause: AiDiagnosis; model: string | null }> {
  try {
    const { data, error } = await getSupabase().functions.invoke('validate-photo', { body: { photoId } });
    return { cause: diagnoseResponse(error as Parameters<typeof diagnoseResponse>[0], data), model: modelOf(data) };
  } catch {
    return { cause: 'network', model: null };
  }
}

/** Le serveur a-t-il bien reçu CETTE photo : ligne avec la même empreinte, et fichier présent avec la même taille ? */
export async function confirmEvidence(item: { agencyId: string; inspectionId: string; sha256: string; bytes: number }, photoId: string): Promise<boolean> {
  const supabase = getSupabase();
  const { data: row } = await supabase.from('inspection_v2_photos').select('sha256').eq('id', photoId).maybeSingle();
  if (!row || (row as { sha256: string | null }).sha256 !== item.sha256) return false;
  const { data: files } = await supabase.storage.from(EVIDENCE_BUCKET).list(`${item.agencyId}/${item.inspectionId}`, { search: `${item.sha256}.jpg`, limit: 5 });
  const file = (files ?? []).find((f) => f.name === `${item.sha256}.jpg`);
  const size = (file?.metadata as { size?: number } | null | undefined)?.size;
  return !!file && (size === undefined || size === item.bytes);
}

/** Rattache un gros plan à sa détection (le serveur vérifie qu'ils appartiennent à la même inspection). */
export async function attachCloseup(findingId: string, photoId: string): Promise<void> {
  const { error } = await getSupabase().rpc('attach_closeup', { p_finding_id: findingId, p_photo_id: photoId });
  if (error) throw error;
}
