// M3ak — contrôle d'UNE photo du tour de la voiture, pendant le tour (1 à 2 s) : voiture visible, face, netteté, lumière, plaque.
// Une face ne devient « verte » dans l'app qu'après cette validation. Le serveur vérifie aussi que le fichier reçu a bien l'empreinte
// SHA-256 annoncée par le téléphone : sinon la photo est refusée (fichier modifié ou corrompu).
//
// Modèle : celui réglé pour l'entreprise dans la console d'administration (photo_check_model) ; sinon secret VALIDATE_MODEL ; sinon `gemini-2.5-flash-lite`
// (le plus rapide et le moins cher des modèles stables, qui suffit à ce contrôle simple). Si l'IA n'est pas disponible, la fonction répond `ai_unavailable` et l'app continue avec
// le gyroscope seul (mode manuel) : un départ n'est jamais bloqué à cause de l'IA.

import { callPinnedGemini, listGeminiModels, PinnedModelError } from '../_shared/gemini-pinned.ts';
import { CLEANLINESS_PROMPT, CLEANLINESS_SCHEMA, judgePhoto, plateCheck, sanitizeCleanliness, sanitizePhotoCheck, VALIDATE_PROMPT, VALIDATE_SCHEMA } from '../_shared/inspection-v2.ts';
import { FALLBACK_INSPECTION_MODEL, FALLBACK_PHOTO_CHECK_MODEL, pickModel, resolveDefaultModel } from '../_shared/ai-models.ts';
import { checkAiQuota, recordAiCall } from '../_shared/ai-quota.ts';
import { agencyActive } from '../_shared/membership.ts';
import { agencyGeminiKey, authenticate, downloadBytes, isUuid, json, sha256Hex, toBase64 } from '../_shared/inspection-server.ts';

Deno.serve(async (request) => {
  const auth = await authenticate(request);
  if (auth instanceof Response) return auth;
  const { supabase, admin } = auth;

  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return json({ ok: false, error: 'invalid_request' }, 400);
  }
  if (!isUuid(body.photoId)) return json({ ok: false, error: 'invalid_request' }, 400);

  // La RLS limite cette lecture aux photos que l'appelant a le droit de voir.
  const { data: photo } = await supabase.from('inspection_v2_photos').select('id, inspection_id, agency_id, kind, angle, url, sha256, storage_bucket').eq('id', body.photoId).maybeSingle();
  if (!photo) return json({ ok: false, error: 'not_found' }, 404);
  const { data: inspection } = await admin.from('inspections').select('version, etat, vehicle_id').eq('id', photo.inspection_id).maybeSingle();
  if (!inspection || inspection.version !== 2 || inspection.etat === 'signee') return json({ ok: false, error: 'invalid_state' }, 409);

  if (!(await agencyActive(admin, photo.agency_id as string))) return json({ ok: false, error: 'access_expired' });
  const settings = await agencyGeminiKey(admin, photo.agency_id as string);
  if ('error' in settings) return json({ ok: false, error: 'ai_unavailable', detail: settings.error });

  const bytes = await downloadBytes(admin, photo.storage_bucket as string, photo.url as string, photo.agency_id as string);
  if (!bytes) return json({ ok: false, error: 'file_missing' });

  const hash = await sha256Hex(bytes);
  if (photo.sha256 && hash !== photo.sha256) {
    await admin.from('inspection_v2_photos').update({ validation: 'refusee', reject_reason: 'hash_mismatch' }).eq('id', photo.id);
    await admin.rpc('audit_inspection', { p_inspection_id: photo.inspection_id, p_action: 'photo_hash_mismatch', p_details: { photo_id: photo.id } });
    return json({ ok: true, validation: 'refusee', reasons: ['hash_mismatch'], detectedFace: null, plate: null, dirty: false });
  }

  // Plafond journalier de contrôles de photos (réglé dans la console admin) : l'app continue alors sans l'IA (photo « non vérifiée »), le départ n'est jamais bloqué.
  const quota = await checkAiQuota(admin, photo.agency_id as string, 'photo_check');
  if (!quota.allowed) return json({ ok: false, error: 'ai_unavailable', detail: 'ai_limit' });
  const picked = pickModel(settings.photoCheckModel, Deno.env.get('VALIDATE_MODEL'), FALLBACK_PHOTO_CHECK_MODEL);
  // Sans réglage : le plus récent modèle « flash-lite » stable que CETTE clé peut utiliser (un nom figé peut être retiré par Google).
  const model = picked.source === 'default' ? await resolveDefaultModel(settings.key, 'flash-lite', picked.model, listGeminiModels) : picked.model;
  const hint = photo.kind === 'interior' ? 'Photo de l\'intérieur ou du coffre.' : photo.kind === 'closeup' ? 'Gros plan d\'un dommage.' : String(photo.angle).startsWith('jante_') ? 'Photo basse d\'une roue.' : 'Photo d\'une face extérieure de la voiture.';
  try {
    const { json: raw, usage } = await callPinnedGemini(settings.key, model, VALIDATE_PROMPT, [{ text: hint }, { inlineData: { mimeType: 'image/jpeg', data: toBase64(bytes) } }], VALIDATE_SCHEMA, 15_000);
    await recordAiCall(admin, photo.agency_id as string, 'photo_check', true, model, usage);
    const check = sanitizePhotoCheck(raw);
    if (!check) return json({ ok: false, error: 'ai_unavailable', detail: 'invalid_response' });
    // Photo d'intérieur : la propreté vient d'une consigne dédiée avec le modèle de l'analyse (plus précis). Au moindre échec, on garde l'avis du contrôle rapide.
    let cleanliness: string | null = check.cleanliness && check.cleanliness !== 'inconnu' ? check.cleanliness : null;
    if (photo.kind === 'interior') {
      try {
        const cleanPicked = pickModel(settings.inspectionModel, Deno.env.get('INSPECT_MODEL'), FALLBACK_INSPECTION_MODEL);
        const cleanModel = cleanPicked.source === 'default' ? await resolveDefaultModel(settings.key, 'flash', cleanPicked.model, listGeminiModels) : cleanPicked.model;
        const clean = await callPinnedGemini(settings.key, cleanModel, CLEANLINESS_PROMPT, [{ text: "Photo de l'intérieur." }, { inlineData: { mimeType: 'image/jpeg', data: toBase64(bytes) } }], CLEANLINESS_SCHEMA, 25_000);
        const level = sanitizeCleanliness(clean.json)?.level;
        if (level && level !== 'inconnu') cleanliness = level;
      } catch {
        // contrôle rapide conservé
      }
    }
    const kind = photo.kind === 'interior' ? 'interior' : photo.kind === 'closeup' ? 'closeup' : String(photo.angle).startsWith('jante_') ? 'wheel' : 'face';
    // Un gros plan ou une photo de roue n'a pas de « face » à reconnaître.
    const verdict = judgePhoto(check, kind);
    // Est-ce la bonne voiture ? Plaque lue sur la photo comparée à celle de la voiture de la location (indication, jamais un blocage ici).
    const { data: vehicle } = await admin.from('vehicles').select('immatriculation').eq('id', inspection.vehicle_id as string).maybeSingle();
    const plate = plateCheck(verdict.plate, vehicle?.immatriculation as string | undefined);
    await admin.from('inspection_v2_photos').update({ validation: verdict.validation, reject_reason: verdict.reasons[0] ?? null, detected_face: verdict.detectedFace, detected_interior: verdict.detectedInterior, sharpness: check.sharpness, plate_read: verdict.plate, plate_check: plate, read_cleanliness: cleanliness, ...(check.odometer != null || check.fuel_eighths != null ? { read_odometer: check.odometer ?? null, read_fuel_eighths: check.fuel_eighths ?? null } : {}) }).eq('id', photo.id);
    return json({ ok: true, ...verdict, plateCheck: plate, model, usage });
  } catch (error) {
    const status = error instanceof PinnedModelError ? error.status : 0;
    if (error instanceof PinnedModelError) await recordAiCall(admin, photo.agency_id as string, 'photo_check', false, model, undefined, `provider_${status}`);
    console.error('Échec du contrôle de photo :', error instanceof Error ? error.message.slice(0, 140) : 'unknown');
    if (status === 429 || status === 503) return json({ ok: false, error: 'ai_busy', model });
    // Cause précise pour l'écran « Pourquoi ? » : modèle retiré par Google (404), clé refusée (401/403, ou 400 « API key not valid »), réponse inutilisable (502).
    const message = error instanceof Error ? error.message : '';
    const detail = status === 404 ? 'model_unavailable' : status === 401 || status === 403 || (status === 400 && /api key/i.test(message)) ? 'key_rejected' : status === 502 ? 'invalid_response' : undefined;
    return json({ ok: false, error: 'ai_unavailable', detail, model });
  }
});
