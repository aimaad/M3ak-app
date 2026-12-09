// Parties de l'inspection choisies par le propriétaire : carrosserie (tour de la voiture, roues comprises) et intérieur. Quelle étape vient ensuite ? Logique pure.
// Les roues n'ont plus d'étape à part : elles sont visibles sur les photos du tour, et l'IA y contrôle aussi les jantes et les pneus.
export type StageKey = 'body' | 'interior';
export type StagePolicy = { inspectBody: boolean; inspectInterior: boolean };
export const ALL_STAGES: StagePolicy = { inspectBody: true, inspectInterior: true };

export type StageRoute = '/inspection/tour' | '/inspection/interieur';
/** `photos` : l'étape « intérieur » comprend les 4 photos (sinon seulement le formulaire : kilométrage, carburant…). */
export type NextStep = { route: StageRoute; photos: boolean };

/**
 * Étape suivante. `after` = l'étape qui vient de se terminer (`start` = on entre dans l'inspection).
 * Après la carrosserie vient toujours l'écran « intérieur » : il porte le formulaire (kilométrage, carburant) puis l'analyse, même sans photos d'intérieur.
 */
export function nextStep(after: StageKey | 'start', policy: StagePolicy): NextStep {
  const interior: NextStep = { route: '/inspection/interieur', photos: policy.inspectInterior };
  if (after === 'start' && policy.inspectBody) return { route: '/inspection/tour', photos: true };
  return interior;
}

/** Au moins une partie doit rester active : retourne le réglage modifié, ou `null` s'il désactiverait la dernière. */
export function withStage(policy: StagePolicy, stage: keyof StagePolicy, enabled: boolean): StagePolicy | null {
  const next = { ...policy, [stage]: enabled };
  return next.inspectBody || next.inspectInterior ? next : null;
}
