// M3ak — utilitaires communs aux fonctions serveur de l'inspection v2 (authentification, clé Gemini de l'entreprise, lecture des preuves).
// Mêmes garde-fous que `analyze-inspection` : clé Gemini PROPRE À L'ENTREPRISE, accord du propriétaire, aucune clé globale, aucune image
// stockée ou journalisée par la fonction, lecture des preuves avec le rôle service seulement après contrôle des droits de l'appelant (RLS).

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.45.4';
import { pathUnder } from './storage-paths.ts';
import { encodeBase64 } from 'https://deno.land/std@0.224.0/encoding/base64.ts';

export const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};
export const EVIDENCE_BUCKET = 'inspection-evidence';
export const LEGACY_BUCKET = 'inspection-photos';
/** Durée de validité des liens envoyés au client (contrat, rapport de retour) : ils donnent accès sans connexion à un PDF avec CIN et signatures, donc courte. */
export const SHARE_LINK_SECONDS = 48 * 60 * 60;
export const MAX_PHOTO_BYTES = 6 * 1024 * 1024;

export type Admin = ReturnType<typeof createClient>;

export function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' } });
}

export type Authed = { supabase: Admin; admin: Admin; userId: string };

/** Vérifie la session de l'appelant ; renvoie un client « utilisateur » (RLS) et un client « service ». */
export async function authenticate(request: Request): Promise<Authed | Response> {
  if (request.method === 'OPTIONS') return new Response('ok', { headers: CORS_HEADERS });
  if (request.method !== 'POST') return json({ ok: false, error: 'invalid_request' }, 405);
  const authorization = request.headers.get('Authorization');
  if (!authorization) return json({ ok: false, error: 'not_authenticated' }, 401);
  const supabase = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, { global: { headers: { Authorization: authorization } }, auth: { persistSession: false } });
  const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });
  const { data, error } = await supabase.auth.getUser();
  if (error || !data.user) return json({ ok: false, error: 'not_authenticated' }, 401);
  return { supabase, admin, userId: data.user.id };
}

/** Clé Gemini de l'entreprise (si le propriétaire a activé l'analyse des inspections) et les modèles réglés pour elle dans la console d'administration. */
export async function agencyGeminiKey(admin: Admin, agencyId: string): Promise<{ key: string; photoCheckModel: string | null; inspectionModel: string | null } | { error: 'ocr_not_configured' | 'ocr_disabled' }> {
  const { data } = await admin.from('agency_ocr_settings').select('inspection_enabled, gemini_api_key, photo_check_model, inspection_model').eq('agency_id', agencyId).maybeSingle();
  if (!data?.gemini_api_key) return { error: 'ocr_not_configured' };
  if (!data.inspection_enabled) return { error: 'ocr_disabled' };
  return { key: data.gemini_api_key as string, photoCheckModel: (data.photo_check_model as string | null) ?? null, inspectionModel: (data.inspection_model as string | null) ?? null };
}

export async function sha256Hex(bytes: Uint8Array): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

const READABLE_BUCKETS = new Set([EVIDENCE_BUCKET, LEGACY_BUCKET]);

/** Lit une photo de preuve avec le rôle service : seulement un bucket d'inspection ET un fichier du dossier de l'agence (sinon `null`, comme un fichier absent). */
export async function downloadBytes(admin: Admin, bucket: string, path: string, agencyId: string): Promise<Uint8Array | null> {
  if (!READABLE_BUCKETS.has(bucket) || !pathUnder(path, agencyId)) return null;
  const { data, error } = await admin.storage.from(bucket).download(path);
  if (error || !data) return null;
  const bytes = new Uint8Array(await data.arrayBuffer());
  return bytes.byteLength > MAX_PHOTO_BYTES ? null : bytes;
}

export { pathUnder };
export const toBase64 = (bytes: Uint8Array): string => encodeBase64(bytes);
export const isUuid = (value: unknown): value is string => typeof value === 'string' && /^[0-9a-f-]{36}$/i.test(value);
