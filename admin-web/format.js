// Fonctions pures de la console (testées avec Jest) : mise en forme et calculs, sans accès au DOM ni au réseau.

export function formatInt(value) {
  return new Intl.NumberFormat('fr-FR').format(Number(value) || 0);
}

export function formatUsd(value) {
  if (value === null || value === undefined) return '—';
  return new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'USD', maximumFractionDigits: 4 }).format(value);
}

export function formatMad(valueUsd, usdToMad) {
  if (valueUsd === null || valueUsd === undefined || !usdToMad) return '—';
  return new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'MAD', maximumFractionDigits: 2 }).format(valueUsd * usdToMad);
}

export function formatDate(iso) {
  if (!iso) return '—';
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? '—' : date.toLocaleDateString('fr-FR', { day: '2-digit', month: 'short', year: 'numeric' });
}

/** Début (inclus) et fin (exclue) de la période choisie, en ISO ; null = sans borne. */
export function periodRange(period, now = new Date()) {
  if (period === 'month') {
    return { from: new Date(now.getFullYear(), now.getMonth(), 1).toISOString(), to: null };
  }
  if (period === '30d') {
    return { from: new Date(now.getTime() - 30 * 24 * 3600 * 1000).toISOString(), to: null };
  }
  return { from: null, to: null };
}

/** Totaux de la période. `costComplete` est faux si une entreprise payante n'a pas de coût calculable (tarif non saisi). */
export function summarize(agencies) {
  const total = { agencies: agencies.length, withKey: 0, enabled: 0, scans: 0, failed: 0, inputTokens: 0, outputTokens: 0, costUsd: 0, costComplete: true };
  for (const a of agencies) {
    if (a.key_set) total.withKey += 1;
    if (a.cloud_enabled) total.enabled += 1;
    total.scans += a.scans || 0;
    total.failed += a.scans_failed || 0;
    total.inputTokens += a.input_tokens || 0;
    total.outputTokens += a.output_tokens || 0;
    if (a.cost_usd === null || a.cost_usd === undefined) total.costComplete = false;
    else total.costUsd += Number(a.cost_usd);
  }
  return total;
}

/** Même règle que le serveur : 20 à 200 caractères, sans espace. Le serveur reste l'autorité. */
export function validateKey(raw) {
  const key = String(raw ?? '').trim();
  if (!key) return 'required';
  if (key.length < 20 || key.length > 200 || /\s/.test(key)) return 'format';
  return null;
}

/** Nombre saisi (virgule ou point) → nombre ≥ 0, null si vide, NaN si invalide. */
export function parseDecimal(raw) {
  const text = String(raw ?? '').trim().replace(',', '.');
  if (text === '') return null;
  const value = Number(text);
  return Number.isFinite(value) && value >= 0 ? value : Number.NaN;
}

export function costLabel(agency, usdToMad) {
  if (agency.key_tier === 'free' && agency.key_set) return 'Gratuit (0)';
  if (!agency.key_set && !agency.scans) return '—';
  if (agency.cost_usd === null || agency.cost_usd === undefined) return 'Tarif non configuré';
  const mad = formatMad(agency.cost_usd, usdToMad);
  return mad === '—' ? formatUsd(agency.cost_usd) : `${formatUsd(agency.cost_usd)} ≈ ${mad}`;
}

export function adminErrorMessage(error) {
  const message = String(error?.message ?? '');
  if (message.includes('invalid_key_format')) return 'Clé invalide : vérifiez qu’elle est copiée en entier, sans espace.';
  if (message.includes('agency_not_found')) return 'Entreprise introuvable.';
  if (message.includes('invalid_tier')) return "Offre inconnue (choisissez gratuite ou payante).";
  if (message.includes('key_not_set')) return "Aucune clé en place : saisissez une clé.";
  if (message.includes('invalid_pricing')) return 'Tarif invalide (nombres positifs).';
  if (message.includes('invalid_limit')) return 'Plafond invalide : un nombre entier de 1 à 100 000 (jamais illimité).';
  if (message.includes('invalid_email')) return 'Adresse e-mail invalide.';
  if (message.includes('invalid_name')) return "Nom de l'agence invalide (2 à 120 caractères).";
  if (message.includes('invalid_days')) return 'Nombre de jours invalide (entre 1 et 3650).';
  if (message.includes('owner_exists')) return 'Cette agence a déjà un propriétaire.';
  if (message.includes('model_below_thresholds')) return 'Ce modèle a été évalué sous les seuils (rappel 90 %, kilométrage exact 95 %) : il ne peut pas servir à l’analyse d’inspection.';
  if (message.includes('model_not_evaluated')) return 'Ce modèle n’a jamais été évalué : cochez la confirmation pour l’utiliser quand même.';
  if (message.includes('invalid_model')) return 'Nom de modèle invalide : un nom exact et stable, par exemple gemini-2.5-flash (jamais « latest » ni préversion).';
  if (message.includes('not_allowed')) return 'Accès réservé aux administrateurs BIBIP.';
  if (message.includes('Invalid login')) return 'E-mail ou mot de passe incorrect.';
  if (/network|fetch|internet/i.test(message)) return 'Connexion impossible. Vérifiez votre connexion internet, puis réessayez.';
  return "L'opération n'a pas fonctionné. Réessayez ; si le problème continue, vérifiez que la base de données est à jour.";
}

/** Mot de passe de la console : 8 caractères minimum (plus strict que l'app, car ce compte administre la plateforme). */
export function validateNewPassword(password, confirm) {
  if (!password || password.length < 8) return 'Le mot de passe doit contenir au moins 8 caractères.';
  if (password !== confirm) return 'Les mots de passe ne correspondent pas.';
  return null;
}

/** Code reçu par e-mail : 4 à 10 chiffres (la longueur dépend de la configuration Supabase). */
export function normalizeCode(raw) {
  return String(raw ?? '').replace(/\D/g, '').slice(0, 10);
}

export function isValidCode(code) {
  return /^\d{4,10}$/.test(code);
}

export function isValidEmail(email) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(email ?? '').trim());
}

/** État d'accès d'une agence pour la console : { kind: 'ok' | 'warn' | 'off', label }. */
export function accessStatus(agency, now = new Date()) {
  if (agency.suspended) return { kind: 'off', label: 'Suspendue' };
  if (!agency.access_until) return { kind: 'ok', label: 'Illimité' };
  const end = new Date(agency.access_until);
  const days = Math.ceil((end.getTime() - now.getTime()) / 86400000);
  if (days <= 0) return { kind: 'off', label: 'Essai terminé' };
  return { kind: days <= 2 ? 'warn' : 'ok', label: `Essai : ${days} j restant${days > 1 ? 's' : ''}` };
}

// ---------- Modèles IA de l'inspection ----------
/** Nom exact d'un modèle stable (même règle que la base) : jamais « latest », préversion ni expérimental. */
export function isStableModel(name) {
  const value = String(name ?? '').trim();
  return /^gemini-\d+(\.\d+)?-(flash-lite|flash|pro)(-\d{3})?$/.test(value);
}

export const MODEL_STATUS_LABEL = { passed: 'Seuils atteints', failed: 'Sous les seuils', unevaluated: 'Non évalué' };

const percent = (value) => (value === null || value === undefined ? '—' : `${Math.round(Number(value) * 1000) / 10} %`);

/** Plafond d'appels IA saisi : entier de 1 à 100 000. Vide = `null` (valeur par défaut de la plateforme) ; tout le reste (0, négatif, décimal, texte) = NaN (refusé). Jamais « illimité ». */
export const MAX_AI_LIMIT = 100000;
export function parseLimit(text) {
  const trimmed = String(text ?? '').trim();
  if (trimmed === '') return null;
  if (!/^\d+$/.test(trimmed)) return Number.NaN;
  const value = Number(trimmed);
  return value >= 1 && value <= MAX_AI_LIMIT ? value : Number.NaN;
}

/** Résultat d'évaluation affiché à côté d'un modèle : rappel, précision, gravité, kilométrage, carburant, temps, coût. */
export function evaluationLabel(model) {
  if (!model || model.status === 'unevaluated' || !model.evaluated_at) return 'Jamais évalué';
  const cost = model.avg_cost_usd === null || model.avg_cost_usd === undefined ? 'coût inconnu' : `${Number(model.avg_cost_usd).toFixed(4)} USD / analyse`;
  return `Rappel ${percent(model.recall)} · précision ${percent(model.precision)} · gravité ${percent(model.severity)} · km exact ${percent(model.odometer_exact)} · carburant ${percent(model.fuel_exact)} · ${cost}`;
}

/** Modèles que la console PROPOSE pour l'analyse d'inspection : uniquement ceux qui ont passé les seuils (les autres se voient mais ne se choisissent pas). */
export function inspectionChoices(models) {
  return [...(models ?? [])].filter((m) => m.status === 'passed').sort((a, b) => String(a.model).localeCompare(String(b.model)));
}
