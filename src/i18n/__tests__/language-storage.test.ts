/* eslint-disable import/first -- les « jest.mock » doivent précéder les imports */
const mockStore: Record<string, string> = {};
jest.mock('@react-native-async-storage/async-storage', () => ({
  __esModule: true,
  default: {
    getItem: async (key: string) => mockStore[key] ?? null,
    setItem: async (key: string, value: string) => {
      mockStore[key] = value;
    },
  },
}));

import i18n from '@/i18n';
import { initLanguagePersistence, LANGUAGE_KEY, parseStoredLanguage } from '@/i18n/language-storage';

describe('langue mémorisée', () => {
  it('ne reconnaît que les langues prises en charge', () => {
    expect(parseStoredLanguage('ar')).toBe('ar');
    expect(parseStoredLanguage('fr')).toBe('fr');
    expect(parseStoredLanguage('en')).toBeNull();
    expect(parseStoredLanguage(null)).toBeNull();
  });

  it('retrouve la langue choisie au démarrage puis mémorise chaque changement', async () => {
    mockStore[LANGUAGE_KEY] = 'ar';
    await initLanguagePersistence();
    expect(i18n.language).toBe('ar');
    await i18n.changeLanguage('fr');
    await Promise.resolve();
    expect(mockStore[LANGUAGE_KEY]).toBe('fr');
  });
});
