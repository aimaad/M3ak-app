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

// ------------------------------------------------------------------ valeur de secours CHOISIE AUTOMATIQUEMENT parmi les modèles de la clé
// Un nom figé finit par être retiré (ou réservé aux anciens comptes) par Google : sans réglage, on demande à Google quels modèles la clé peut utiliser
// et on prend le plus récent modèle STABLE de la famille voulue. En cas d'échec de la liste, on garde la valeur de secours ci-dessus.

export type ModelFamily = 'flash-lite' | 'flash';

/** Plus récent modèle stable de la famille parmi `available` (noms de la liste Google), sinon `fallback`. */
export function chooseDefaultModel(available: readonly string[], family: ModelFamily, fallback: string): string {
  const pattern = new RegExp(`^gemini-(\\d+(?:\\.\\d+)?)-${family}(?:-\\d{3})?$`);
  const candidates = available
    .map((raw) => raw.replace(/^models\//, ''))
    .filter((name) => isStableModelName(name) && !/(latest|preview|exp|thinking|tts|image|live|audio)/.test(name))
    .map((name) => ({ name, version: Number(pattern.exec(name)?.[1] ?? NaN) }))
    .filter((c) => Number.isFinite(c.version))
    // Version la plus récente d'abord ; à version égale, le nom sans suffixe numérique (alias stable) avant « -001 ».
    .sort((a, b) => b.version - a.version || a.name.length - b.name.length);
  return candidates[0]?.name ?? fallback;
}

const discoveryCache = new Map<string, { at: number; names: string[] }>();
const DISCOVERY_CACHE_MS = 10 * 60 * 1000;

/** Modèle de secours pour cette clé : le plus récent stable de la famille (liste mise en cache 10 min), sinon la valeur de secours figée. Ne lève jamais d'erreur. */
export async function resolveDefaultModel(apiKey: string, family: ModelFamily, fallback: string, list: (key: string) => Promise<string[]>, now: number = Date.now()): Promise<string> {
  const cacheKey = apiKey.slice(-8);
  const cached = discoveryCache.get(cacheKey);
  let names: string[];
  if (cached && now - cached.at < DISCOVERY_CACHE_MS) {
    names = cached.names;
  } else {
    try {
      names = await list(apiKey);
    } catch {
      names = [];
    }
    if (names.length > 0) discoveryCache.set(cacheKey, { at: now, names });
  }
  return chooseDefaultModel(names, family, fallback);
}

/** Vide la mémoire de la liste (tests). */
export const clearModelDiscoveryCache = (): void => discoveryCache.clear();
