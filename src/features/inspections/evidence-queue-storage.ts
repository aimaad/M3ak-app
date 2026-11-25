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
