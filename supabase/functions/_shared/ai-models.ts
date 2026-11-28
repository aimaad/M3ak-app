// M3ak — quel modèle IA pour quelle fonction : réglé PAR ENTREPRISE dans la console d'administration (agency_ocr_settings), sinon valeur de secours.
// Ordre : 1. modèle de l'entreprise · 2. secret du projet (VALIDATE_MODEL / INSPECT_MODEL) · 3. valeur par défaut ci-dessous.
// Seuls les modèles STABLES sont acceptés (jamais « latest », préversion ni expérimental) : un nom invalide est ignoré, jamais utilisé.

/** Même règle que `isStableModelName` (inspection-v2.ts) et que la base : nom exact, ni « latest », ni préversion, ni expérimental. */
const isStableModelName = (name: string): boolean => /^gemini-\d+(\.\d+)?-(flash-lite|flash|pro)(-\d{3})?$/.test(name);

/** Contrôle des photos pendant le tour : le plus rapide et le moins cher des modèles stables, qui suffit à ce contrôle simple. */
export const FALLBACK_PHOTO_CHECK_MODEL = 'gemini-2.5-flash-lite';
/** Analyse complète d'un retour : modèle « flash » stable. À remplacer par un modèle évalué (npm run eval:inspection) depuis la console. */
export const FALLBACK_INSPECTION_MODEL = 'gemini-2.5-flash';

export type ModelChoice = { model: string; source: 'agency' | 'env' | 'default' };

export function pickModel(agencyModel: unknown, envModel: unknown, fallback: string): ModelChoice {
  const valid = (value: unknown): value is string => typeof value === 'string' && isStableModelName(value.trim());
  if (valid(agencyModel)) return { model: agencyModel.trim(), source: 'agency' };
  if (valid(envModel)) return { model: envModel.trim(), source: 'env' };
  return { model: fallback, source: 'default' };
}
