// M3ak — analyse complète d'une inspection v2 par Gemini : plaque, kilométrage, carburant, voyants et dommages (avec cadre sur la photo).
// L'IA PROPOSE, l'humain décide : toutes les détections sont enregistrées avec la décision « proposé ».
//
// Modèle FIGÉ (nom exact d'un modèle stable, jamais « latest » ni une préversion) : celui réglé pour l'entreprise dans la console d'administration
// (inspection_model, choisi parmi les modèles évalués avec `npm run eval:inspection`) ; sinon secret INSPECT_MODEL ; sinon `gemini-2.5-flash`.
// Le nom du modèle réellement utilisé et la version du prompt sont enregistrés sur chaque inspection. Sans réponse de l'IA : `analysis_failed` et l'app passe en mode manuel.

import { FALLBACK_INSPECTION_MODEL, pickModel, resolveDefaultModel } from '../_shared/ai-models.ts';
import { callPinnedGemini, listGeminiModels, PinnedModelError } from '../_shared/gemini-pinned.ts';
import {
  ANGLE_OF_INTERIOR, costUsd, effectiveFace, FACES, INSPECT_SCHEMA, inspectPrompt, INTERIOR_SHOTS, MODEL_PRICING_USD_PER_M,
  photoLabel, plateCheck, PROMPT_VERSION, sanitizeInspection, type Face, type KnownDamage, WHEELS,
} from '../_shared/inspection-v2.ts';
import { agencyActive } from '../_shared/membership.ts';
import { checkAiQuota, recordAiCall } from '../_shared/ai-quota.ts';
import { agencyGeminiKey, authenticate, downloadBytes, EVIDENCE_BUCKET, isUuid, json, LEGACY_BUCKET, sha256Hex, toBase64 } from '../_shared/inspection-server.ts';
import type { PinnedPart } from '../_shared/gemini-pinned.ts';

type PhotoRow = { id: string; angle: string; kind: string; url: string; sha256: string | null; sharpness: number | null; storage_bucket: string; validation: string; detected_face: string | null };
const faceOf = (p: PhotoRow): Face | null => effectiveFace({ angle: p.angle, kind: p.kind, detectedFace: p.detected_face });
const DEPART_MAX = 8; // photos du départ envoyées au retour (limite mémoire de la fonction)
const PER_FACE = 2; // les 2 photos les plus nettes de chaque face partent à l'analyse (le reste ne sert qu'à la preuve) ; 1 seule au retour, où les photos du départ s'y ajoutent (limite mémoire)

function best(photos: PhotoRow[], count: number): PhotoRow[] {
  return [...photos].sort((a, b) => (b.sharpness ?? 0) - (a.sharpness ?? 0)).slice(0, count);
}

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
  if (!isUuid(body.inspectionId)) return json({ ok: false, error: 'invalid_request' }, 400);
  const { data: row } = await supabase.from('inspections').select('id, agency_id, rental_id, vehicle_id, type, version, etat, plate_override, kilometrage, fuel_eighths').eq('id', body.inspectionId).maybeSingle();
  if (!row) return json({ ok: false, error: 'not_found' }, 404);
  if (row.version !== 2 || row.etat === 'signee') return json({ ok: false, error: 'invalid_state' }, 409);

  if (!(await agencyActive(admin, row.agency_id as string))) return json({ ok: false, error: 'access_expired' });
  const settings = await agencyGeminiKey(admin, row.agency_id as string);
  if ('error' in settings) return json({ ok: false, error: settings.error });
  // Plafond journalier d'analyses (réglé dans la console admin) : refusé AVANT de lire les photos et d'appeler l'IA.
  const quota = await checkAiQuota(admin, row.agency_id as string, 'inspection');
  if (!quota.allowed) return json({ ok: false, error: 'ai_limit', used: quota.used, limit: quota.limit });
  const picked = pickModel(settings.inspectionModel, Deno.env.get('INSPECT_MODEL'), FALLBACK_INSPECTION_MODEL);
  // Sans réglage : le plus récent modèle « flash » stable que CETTE clé peut utiliser (un nom figé peut être retiré par Google).
  const model = picked.source === 'default' ? await resolveDefaultModel(settings.key, 'flash', picked.model, listGeminiModels) : picked.model;

  const { data: vehicle } = await admin.from('vehicles').select('immatriculation').eq('id', row.vehicle_id).maybeSingle();
  const { data: allPhotos } = await admin.from('inspection_v2_photos').select('id, angle, kind, url, sha256, sharpness, storage_bucket, validation, detected_face').eq('inspection_id', row.id);
  const photos = ((allPhotos ?? []) as PhotoRow[]).filter((p) => p.validation !== 'refusee');

  // Tour complet : les 8 faces doivent avoir au moins une photo validée.
  // La face RECONNUE par le serveur compte (l'angle visé est gardé pour l'historique).
  const missingFaces = FACES.filter((face) => !photos.some((p) => faceOf(p) === face && p.validation === 'valide'));
  if (missingFaces.length > 0) return json({ ok: false, error: 'incomplete_tour', missingFaces });

  // Photos envoyées à l'analyse, étiquetées [P1], [P2]… (seules ces étiquettes sont acceptées dans la réponse).
  const selected: PhotoRow[] = [
    ...FACES.flatMap((face) => best(photos.filter((p) => faceOf(p) === face && p.validation === 'valide'), row.type === 'retour' ? 1 : PER_FACE)),
    ...WHEELS.flatMap((wheel) => best(photos.filter((p) => p.angle === wheel), 1)),
    ...INTERIOR_SHOTS.flatMap((shot) => best(photos.filter((p) => p.angle === ANGLE_OF_INTERIOR[shot] && p.kind === 'interior'), 1)),
    ...photos.filter((p) => p.kind === 'closeup'),
  ];
  const parts: PinnedPart[] = [];
  const photoByRef = new Map<string, PhotoRow>();
  const faceByRef = new Map<string, Face | null>();
  let index = 0;
  for (const photo of selected) {
    const bytes = await downloadBytes(admin, photo.storage_bucket, photo.url, row.agency_id as string);
    if (!bytes) continue;
    index += 1;
    const ref = `P${index}`;
    photoByRef.set(ref, photo);
    faceByRef.set(ref, faceOf(photo));
    parts.push({ text: `[${ref}] ${photoLabel({ angle: photo.angle, kind: photo.kind, detectedFace: photo.detected_face })}` });
    parts.push({ inlineData: { mimeType: 'image/jpeg', data: toBase64(bytes) } });
  }
  if (photoByRef.size === 0) return json({ ok: false, error: 'no_photos' });

  // Au retour : la même location au départ (v2 d'abord, sinon l'ancienne inspection photo la plus récente de la voiture).
  let comparedWith: string | null = null;
  if (row.type === 'retour') {
    const { data: depart } = await admin.from('inspections').select('id, version, etat').eq('rental_id', row.rental_id).eq('type', 'depart').order('date_inspection', { ascending: false }).limit(1).maybeSingle();
    if (depart) {
      comparedWith = depart.id as string;
      const v2 = depart.version === 2;
      const { data: departPhotos } = v2
        ? await admin.from('inspection_v2_photos').select('id, angle, kind, url, sha256, sharpness, storage_bucket, validation, detected_face').eq('inspection_id', depart.id)
        : await admin.from('inspection_photos').select('id, angle, url').eq('inspection_id', depart.id);
      // Mémoire : la fonction est limitée (erreur 546 au-delà). Au retour on ne garde du départ que la meilleure photo de chaque face (8 au plus) :
      // le départ sert de repère visuel, pas de preuve détaillée.
      const departList = ((departPhotos ?? []) as Partial<PhotoRow>[]).filter((raw) => raw.validation !== 'refusee');
      const departChosen: Partial<PhotoRow>[] = v2
        ? FACES.flatMap((face) => best((departList as PhotoRow[]).filter((raw) => raw.kind !== 'closeup' && faceOf(raw) === face), 1))
        : departList.slice(0, DEPART_MAX);
      let d = 0;
      for (const raw of departChosen) {
        const bytes = await downloadBytes(admin, v2 ? EVIDENCE_BUCKET : LEGACY_BUCKET, raw.url as string, row.agency_id as string);
        if (!bytes || d >= DEPART_MAX) continue;
        d += 1;
        parts.push({ text: `[DÉPART D${d}] ${v2 ? photoLabel({ angle: raw.angle as string, kind: raw.kind as string, detectedFace: raw.detected_face ?? null }) : raw.angle}` });
        parts.push({ inlineData: { mimeType: 'image/jpeg', data: toBase64(bytes) } });
      }
    }
  }

  const { data: knownRows } = await admin.from('vehicle_damages').select('id, zone, type, gravite').eq('vehicle_id', row.vehicle_id).eq('statut', 'actif').limit(60);
  const known = (knownRows ?? []) as KnownDamage[];
  const mode = row.type === 'reference' ? 'reference' : (row.type as 'depart' | 'retour');

  try {
    parts.push({ text: 'Voici les photos. Réponds au JSON demandé.' });
    const { json: raw, usage } = await callPinnedGemini(settings.key, model, inspectPrompt(mode, known), parts, INSPECT_SCHEMA, 60_000);
    await recordAiCall(admin, row.agency_id as string, 'inspection', true, model, usage);
    const result = sanitizeInspection(raw, new Set(photoByRef.keys()), new Set(known.map((k) => k.id)), faceByRef);
    if (!result) throw new Error('invalid_response');

    // Plaque : si elle est lisible et différente de celle de la voiture, on refuse (mauvaise voiture filmée).
    // « close » (un chiffre de différence) = lecture probablement erronée : on continue. Une confirmation humaine (plate_override) lève aussi le refus.
    const plate = result.plateRead ? plateCheck(result.plateRead, vehicle?.immatriculation as string | undefined) : null;
    const plateMatch = plate === null ? null : plate !== 'mismatch';
    if (plateMatch === false && !row.plate_override) {
      await admin.from('inspections').update({ plate_read: result.plateRead, plate_match: false, quality: { plate_mismatch: true }, model_name: model, prompt_version: PROMPT_VERSION }).eq('id', row.id);
      await admin.rpc('audit_inspection', { p_inspection_id: row.id, p_action: 'plate_mismatch', p_details: { read: result.plateRead } });
      return json({ ok: false, error: 'plate_mismatch', plateRead: result.plateRead });
    }

    // Relancer remplace les propositions de l'IA ; les décisions humaines ne sont jamais effacées.
    await admin.from('inspection_findings').delete().eq('inspection_id', row.id).eq('decision', 'propose');
    const rows = await Promise.all(
      result.findings.map(async (f) => {
        const photo = photoByRef.get(f.photoRef)!;
        const bboxText = f.bbox ? JSON.stringify(f.bbox) : null;
        return {
          inspection_id: row.id, agency_id: row.agency_id, zone: f.zone, type: f.type, gravite: f.severity, confidence: f.confidence, to_verify: f.to_verify,
          photo_id: photo.id, bbox: f.bbox, bbox_sha256: bboxText ? await sha256Hex(new TextEncoder().encode(`${photo.sha256 ?? photo.id}:${bboxText}`)) : null,
          matches_damage_id: f.matchId, decision: 'propose',
        };
      })
    );
    if (rows.length > 0) {
      const { error } = await admin.from('inspection_findings').insert(rows);
      if (error) throw error;
    }

    const { data: current } = await admin.from('inspections').select('quality').eq('id', row.id).maybeSingle();
    await admin.from('inspections').update({
      etat: 'analysee', analysis_status: 'terminee', analyzed_at: new Date().toISOString(),
      // La valeur saisie ou confirmée par l'employé n'est JAMAIS écrasée par la lecture de l'IA : elle ne sert que si rien n'a été renseigné.
      ...(result.odometer !== null && row.kilometrage == null ? { kilometrage: result.odometer } : {}),
      ...(result.fuelEighths !== null && row.fuel_eighths == null ? { fuel_eighths: result.fuelEighths } : {}),
      plate_read: result.plateRead, plate_match: plateMatch, warning_lights: result.warningLights,
      quality: { ...((current?.quality as object) ?? {}), conditions_difficiles: result.difficultConditions, reason: result.qualityReason, compared_with: comparedWith },
      model_name: model, prompt_version: PROMPT_VERSION, raw_analysis: raw,
    }).eq('id', row.id);

    return json({
      ok: true, findings: result.findings.length, newFindings: result.findings.filter((f) => f.isNew).length, toVerify: result.findings.filter((f) => f.to_verify).length,
      odometer: result.odometer, fuelEighths: result.fuelEighths, difficultConditions: result.difficultConditions, compared: comparedWith !== null,
      model, promptVersion: PROMPT_VERSION, usage, costUsd: costUsd(model, usage, MODEL_PRICING_USD_PER_M),
    });
  } catch (error) {
    const status = error instanceof PinnedModelError ? error.status : 0;
    if (error instanceof PinnedModelError) await recordAiCall(admin, row.agency_id as string, 'inspection', false, model, undefined, `provider_${status}`);
    console.error("Échec de l'analyse v2 :", error instanceof Error ? error.message.slice(0, 160) : 'unknown');
    await admin.from('inspections').update({ analysis_status: 'echec' }).eq('id', row.id);
    return json({ ok: false, error: status === 429 || status === 503 ? 'ai_busy' : 'analysis_failed' });
  }
});
