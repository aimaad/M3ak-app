// Progression de l'analyse affichée à l'employé. L'analyse est UN appel au serveur dont la durée exacte n'est pas connue : le pourcentage est une
// ESTIMATION qui avance régulièrement (jamais 100 % avant la fin réelle, qui le fait passer à 100 %). Logique pure.

/** Part de la barre réservée à l'enregistrement des relevés (kilométrage, carburant…) avant l'analyse proprement dite. */
export const SAVING_SHARE = 10;
/** La barre n'atteint jamais ce plafond tant que le serveur n'a pas répondu. */
export const WAITING_CAP = 95;

/** Durée habituelle de l'analyse selon le nombre de photos (ordre de grandeur, ms). */
export const expectedAnalysisMs = (photoCount: number): number => 8000 + Math.max(0, photoCount) * 1200;

/**
 * Pourcentage estimé. `saving` : relevés en cours d'enregistrement (0 à 10 %). Ensuite : de 10 % vers 95 %, de plus en plus lentement
 * (≈ 52 % à la durée attendue, ≈ 74 % au double).
 */
export function estimateProgress({ saving, analysisElapsedMs, expectedMs }: { saving: boolean; analysisElapsedMs: number; expectedMs: number }): number {
  if (saving) return 5;
  const t = Math.max(0, analysisElapsedMs);
  const raw = SAVING_SHARE + (WAITING_CAP - SAVING_SHARE) * (1 - Math.exp(-t / (Math.max(1, expectedMs) / 0.7)));
  return Math.min(WAITING_CAP, Math.round(raw));
}

export type ProgressStep = 'saving' | 'photos' | 'report';
/** Étape décrite à l'employé selon l'avancement. */
export const progressStep = (percent: number): ProgressStep => (percent < 10 ? 'saving' : percent < 70 ? 'photos' : 'report');
