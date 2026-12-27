/**
 * Garde les questions du chat en cours quand l'app est fermée (ou coupée par le téléphone) : à la réouverture, la question reste
 * affichée dans sa conversation avec « Réessayer ». À appeler une seule fois au démarrage de l'app.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';

import { ChatError } from './api';
import { chatJobs, parseStoredJobs } from './chat-jobs';

export const CHAT_JOBS_KEY = 'm3ak.chat.unfinished';

let started = false;

export async function initChatJobsPersistence(): Promise<void> {
  if (started) return;
  started = true;
  try {
    chatJobs.restore(parseStoredJobs(await AsyncStorage.getItem(CHAT_JOBS_KEY)), new ChatError('interrupted'));
  } catch {
    // Lecture impossible : on repart sans rien restaurer.
  }
  chatJobs.subscribe(() => {
    AsyncStorage.setItem(CHAT_JOBS_KEY, JSON.stringify(chatJobs.unfinished())).catch(() => undefined);
  });
}
