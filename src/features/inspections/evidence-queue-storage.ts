import AsyncStorage from '@react-native-async-storage/async-storage';

import type { PendingEvidence } from './evidence-queue';

// Clé distincte de l'ancienne file (`m3ak:pending-inspection-photos`) : les deux files ne se mélangent jamais.
const STORAGE_KEY = 'm3ak:pending-inspection-evidence';

export async function loadEvidenceQueue(): Promise<PendingEvidence[]> {
  const raw = await AsyncStorage.getItem(STORAGE_KEY);
  return raw ? (JSON.parse(raw) as PendingEvidence[]) : [];
}
export async function saveEvidenceQueue(queue: PendingEvidence[]): Promise<void> {
  await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(queue));
}

// Toutes les modifications de la file passent ici, l'une après l'autre : la prise d'une photo (ajout) et l'envoi en cours (mise à jour, retrait)
// ne peuvent plus s'écraser mutuellement (avant : une photo prise pendant un envoi pouvait disparaître de la file).
let chain: Promise<unknown> = Promise.resolve();
export function mutateEvidenceQueue(change: (queue: PendingEvidence[]) => PendingEvidence[]): Promise<PendingEvidence[]> {
  const run = chain.then(async () => {
    const next = change(await loadEvidenceQueue());
    await saveEvidenceQueue(next);
    return next;
  });
  chain = run.catch(() => undefined);
  return run;
}
