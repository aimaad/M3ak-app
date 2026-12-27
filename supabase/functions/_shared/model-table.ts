// M3ak — table des modèles Gemini par type de demande (logique pure, sans Deno : testée côté app).
//   - « light » (lecture de documents, conseils de l'accueil) : « lite », rapide, grand quota gratuit ;
//   - « full » (chat, analyse d'inspection) : modèle complet, meilleure qualité.
// Un modèle principal et UN secours par type ; l'alias « -latest » reste tout dernier recours. Si Google renomme ou retire un modèle,
// on change le nom SANS redéployer le code : `supabase secrets set AI_MODEL_FULL=… AI_MODEL_FULL_FALLBACK=…` (idem AI_MODEL_LIGHT…).
export type ModelTier = 'light' | 'full';

export const FLASH = 'gemini-2.5-flash';
export const FLASH_LITE = 'gemini-2.5-flash-lite';
export const LATEST_ALIAS = 'gemini-flash-latest';

export const DEFAULT_MODELS: Record<ModelTier, { primary: string; fallback: string }> = {
  light: { primary: FLASH_LITE, fallback: FLASH },
  full: { primary: FLASH, fallback: FLASH_LITE },
};

/** Un nom de modèle Gemini plausible (lettres minuscules, chiffres, points et tirets) ; tout le reste est ignoré. */
export const isModelName = (name: string | undefined | null): name is string => !!name && /^gemini-[a-z0-9][a-z0-9.-]{1,60}$/.test(name.trim());

/** Ordre d'essai pour un type de demande : principal, secours, alias. `env` = les réglages AI_MODEL_* (facultatifs). */
export function modelsFor(tier: ModelTier, env: Record<string, string | undefined> = {}): string[] {
  const key = tier === 'full' ? 'AI_MODEL_FULL' : 'AI_MODEL_LIGHT';
  const defaults = DEFAULT_MODELS[tier];
  const primary = isModelName(env[key]) ? (env[key] as string).trim() : defaults.primary;
  const fallback = isModelName(env[`${key}_FALLBACK`]) ? (env[`${key}_FALLBACK`] as string).trim() : defaults.fallback;
  return [...new Set([primary, fallback, LATEST_ALIAS])];
}
