/**
 * Garde la langue choisie (FR / العربية) d'un démarrage à l'autre. Sans cela, l'app revenait à la langue du téléphone à chaque
 * redémarrage. À appeler une seule fois au démarrage de l'app.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { I18nManager } from 'react-native';

import i18n, { isRTL, SUPPORTED_LANGUAGES, type SupportedLanguage } from '@/i18n';

export const LANGUAGE_KEY = 'm3ak.language';

let started = false;

export function parseStoredLanguage(raw: string | null): SupportedLanguage | null {
  return (SUPPORTED_LANGUAGES as readonly string[]).includes(raw ?? '') ? (raw as SupportedLanguage) : null;
}

export async function initLanguagePersistence(): Promise<void> {
  if (started) return;
  started = true;
  try {
    const stored = parseStoredLanguage(await AsyncStorage.getItem(LANGUAGE_KEY));
    if (stored && stored !== i18n.language) {
      await i18n.changeLanguage(stored);
      // Le sens natif (droite → gauche) ne s'applique qu'au prochain démarrage : on le prépare ici.
      I18nManager.allowRTL(isRTL(stored));
      I18nManager.forceRTL(isRTL(stored));
    }
  } catch {
    // Lecture impossible : on garde la langue du téléphone.
  }
  i18n.on('languageChanged', (language: string) => {
    if (parseStoredLanguage(language)) AsyncStorage.setItem(LANGUAGE_KEY, language).catch(() => undefined);
  });
}
