// M3ak — BANC D'ESSAI de l'IA sur UNE photo, sans passer par une inspection : le propriétaire ou le responsable choisit une photo (carrosserie, jante ou intérieur)
// et voit ce que l'IA détecte, avec les MÊMES consignes et le même modèle que l'inspection réelle. Rien n'est enregistré (ni photo, ni résultat, ni inspection).
// Chaque essai consomme un appel IA avec la clé de l'entreprise : réservé au propriétaire et au responsable.

import { callPinnedGemini, listGeminiModels, PinnedModelError } from '../_shared/gemini-pinned.ts';
import {
  CLEANLINESS_PROMPT, CLEANLINESS_SCHEMA, costUsd, INSPECT_SCHEMA, inspectPrompt, MODEL_PRICING_USD_PER_M, PROMPT_VERSION, sanitizeCleanliness, sanitizeInspection, sanitizePhotoCheck, VALIDATE_PROMPT, VALIDATE_SCHEMA,
} from '../_shared/inspection-v2.ts';
import { FALLBACK_INSPECTION_MODEL, FALLBACK_PHOTO_CHECK_MODEL, pickModel, resolveDefaultModel } from '../_shared/ai-models.ts';
import { checkAiQuota, recordAiCall } from '../_shared/ai-quota.ts';
import { agencyActive } from '../_shared/membership.ts';
import { agencyGeminiKey, authenticate, isUuid, json } from '../_shared/inspection-server.ts';

const MAX_BASE64_CHARS = 3_000_000; // ≈ 2,2 Mo : la photo de l'app est réduite à 1080 px avant l'envoi
const MODES = ['carrosserie', 'jante', 'interieur', 'comparaison'] as const;
type Mode = (typeof MODES)[number];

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
  const mode = body.mode as Mode;
  if (!isUuid(body.agencyId) || !MODES.includes(mode) || typeof body.imageBase64 !== 'string' || body.imageBase64.length < 100 || body.imageBase64.length > MAX_BASE64_CHARS) {
    return json({ ok: false, error: 'invalid_request' }, 400);
  }
  // Comparaison : une photo « avant » (départ) en plus, comme au retour d'une vraie location.
  const before = body.imageBeforeBase64;
  if (mode === 'comparaison' && (typeof before !== 'string' || before.length < 100 || before.length > MAX_BASE64_CHARS)) return json({ ok: false, error: 'invalid_request' }, 400);
  const agencyId = body.agencyId;

  // Propriétaire ou responsable seulement (chaque essai coûte un appel IA).
  const { data: manager } = await supabase.rpc('is_agency_manager', { target_agency_id: agencyId });
  if (manager !== true) return json({ ok: false, error: 'not_allowed' }, 403);
  if (!(await agencyActive(admin, agencyId))) return json({ ok: false, error: 'access_expired' });
  const settings = await agencyGeminiKey(admin, agencyId);
  if ('error' in settings) return json({ ok: false, error: settings.error });
  // Plafond journalier d'essais (réglé dans la console admin).
  const quota = await checkAiQuota(admin, agencyId, 'ai_lab');
  if (!quota.allowed) return json({ ok: false, error: 'ai_limit', used: quota.used, limit: quota.limit });

  const part = { inlineData: { mimeType: 'image/jpeg', data: body.imageBase64 } };
  try {
    if (mode === 'interieur') {
      // Vue reconnue : contrôle rapide ; propreté : consigne dédiée avec le modèle de l'analyse (comme dans l'inspection réelle).
      const quickPicked = pickModel(settings.photoCheckModel, Deno.env.get('VALIDATE_MODEL'), FALLBACK_PHOTO_CHECK_MODEL);
      const quickModel = quickPicked.source === 'default' ? await resolveDefaultModel(settings.key, 'flash-lite', quickPicked.model, listGeminiModels) : quickPicked.model;
      const cleanPicked = pickModel(settings.inspectionModel, Deno.env.get('INSPECT_MODEL'), FALLBACK_INSPECTION_MODEL);
      const cleanModel = cleanPicked.source === 'default' ? await resolveDefaultModel(settings.key, 'flash', cleanPicked.model, listGeminiModels) : cleanPicked.model;
      const [quick, clean] = await Promise.all([
        callPinnedGemini(settings.key, quickModel, VALIDATE_PROMPT, [{ text: "Photo de l'intérieur ou du coffre." }, part], VALIDATE_SCHEMA, 30_000),
        callPinnedGemini(settings.key, cleanModel, CLEANLINESS_PROMPT, [{ text: "Photo de l'intérieur." }, part], CLEANLINESS_SCHEMA, 45_000),
      ]);
      const usage = { inputTokens: quick.usage.inputTokens + clean.usage.inputTokens, outputTokens: quick.usage.outputTokens + clean.usage.outputTokens };
      await recordAiCall(admin, agencyId, 'ai_lab', true, cleanModel, usage);
      const check = sanitizePhotoCheck(quick.json);
      const cleanliness = sanitizeCleanliness(clean.json);
      if (!check || !cleanliness) return json({ ok: false, error: 'invalid_response', model: cleanModel });
      return json({ ok: true, mode, model: cleanModel, promptVersion: PROMPT_VERSION, usage, costUsd: costUsd(cleanModel, clean.usage, MODEL_PRICING_USD_PER_M), interior: { cleanliness: cleanliness.level, reason: cleanliness.reason, view: check.interior_view ?? 'inconnu', lighting: check.lighting, sharp: check.sharp } });
    }

    const picked = pickModel(settings.inspectionModel, Deno.env.get('INSPECT_MODEL'), FALLBACK_INSPECTION_MODEL);
    const model = picked.source === 'default' ? await resolveDefaultModel(settings.key, 'flash', picked.model, listGeminiModels) : picked.model;
    const label = mode === 'jante' ? 'roue avant_droit' : 'face avant';
    const parts = mode === 'comparaison'
      ? [{ text: `[DÉPART D1] ${label}` }, { inlineData: { mimeType: 'image/jpeg', data: before as string } }, { text: `[P1] ${label}` }, part]
      : [{ text: `[P1] ${label}` }, part];
    const { json: raw, usage } = await callPinnedGemini(settings.key, model, inspectPrompt(mode === 'comparaison' ? 'retour' : 'depart', []), parts, INSPECT_SCHEMA, 60_000);
    const result = sanitizeInspection(raw, new Set(['P1']), new Set(), new Map());
    await recordAiCall(admin, agencyId, 'ai_lab', true, model, usage);
    if (!result) return json({ ok: false, error: 'invalid_response', model });
    return json({
      ok: true, mode, model, promptVersion: PROMPT_VERSION, usage, costUsd: costUsd(model, usage, MODEL_PRICING_USD_PER_M),
      findings: result.findings.map((f) => ({ zone: f.zone, type: f.type, severity: f.severity, confidence: f.confidence, toVerify: f.to_verify, isNew: f.isNew, bbox: f.bbox })),
      difficultConditions: result.difficultConditions, reason: result.qualityReason,
    });
  } catch (error) {
    const status = error instanceof PinnedModelError ? error.status : 0;
    if (error instanceof PinnedModelError) await recordAiCall(admin, agencyId, 'ai_lab', false, undefined, undefined, `provider_${status}`);
    console.error('Banc d\'essai IA : échec', error instanceof Error ? error.message.slice(0, 140) : 'unknown');
    return json({ ok: false, error: status === 429 ? 'ai_quota' : status === 503 ? 'ai_busy' : 'ai_failed', detail: status ? `provider_${status}` : undefined });
  }
});
