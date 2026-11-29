// Parties de l'inspection choisies par le propriétaire : carrosserie (tour de la voiture), roues, intérieur. Quelle étape vient ensuite ? Logique pure.
export type StageKey = 'body' | 'wheels' | 'interior';
export type StagePolicy = { inspectBody: boolean; inspectWheels: boolean; inspectInterior: boolean };
export const ALL_STAGES: StagePolicy = { inspectBody: true, inspectWheels: true, inspectInterior: true };

export type StageRoute = '/inspection/tour' | '/inspection/roues' | '/inspection/interieur';
/** `photos` : l'étape « intérieur » comprend les 4 photos (sinon seulement le formulaire : kilométrage, carburant…). */
export type NextStep = { route: StageRoute; photos: boolean };

/**
 * Étape suivante. `after` = l'étape qui vient de se terminer (`start` = on entre dans l'inspection).
 * Après la carrosserie et les roues vient toujours l'écran « intérieur » : il porte le formulaire (kilométrage, carburant) puis l'analyse, même sans photos d'intérieur.
 */
export function nextStep(after: StageKey | 'start', policy: StagePolicy): NextStep {
  const interior: NextStep = { route: '/inspection/interieur', photos: policy.inspectInterior };
  if (after === 'start') {
    if (policy.inspectBody) return { route: '/inspection/tour', photos: true };
    if (policy.inspectWheels) return { route: '/inspection/roues', photos: true };
    return interior;
  }
  if (after === 'body' && policy.inspectWheels) return { route: '/inspection/roues', photos: true };
  return interior;
}

/** Au moins une partie doit rester active : retourne le réglage modifié, ou `null` s'il désactiverait la dernière. */
export function withStage(policy: StagePolicy, stage: keyof StagePolicy, enabled: boolean): StagePolicy | null {
  const next = { ...policy, [stage]: enabled };
  return next.inspectBody || next.inspectWheels || next.inspectInterior ? next : null;
}
