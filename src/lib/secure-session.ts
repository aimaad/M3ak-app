// Branchement réel du stockage de session : coffre sécurisé du téléphone (iOS / Android), ancien stockage conservé seulement pour migrer et pour le web
// (le navigateur n'a pas de coffre : il garde l'ancien stockage).
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

import { chunkedStore, type KeyValueStore } from './session-storage';

// Lisible après le premier déverrouillage (le renouvellement de session peut avoir lieu en arrière-plan), jamais copié vers un autre appareil ni dans une sauvegarde.
const OPTIONS: SecureStore.SecureStoreOptions = { keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY };

const secure: KeyValueStore = {
  getItem: (key) => SecureStore.getItemAsync(key, OPTIONS),
  setItem: (key, value) => SecureStore.setItemAsync(key, value, OPTIONS),
  removeItem: (key) => SecureStore.deleteItemAsync(key, OPTIONS),
};

export const sessionStorage: KeyValueStore = Platform.OS === 'web' ? AsyncStorage : chunkedStore(secure, AsyncStorage);
