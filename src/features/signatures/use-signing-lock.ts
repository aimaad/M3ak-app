import { useEffect } from 'react';
import { BackHandler } from 'react-native';

/** Pendant le tracé de la signature, le bouton « retour » (Android) est ignoré : un geste maladroit ne fait plus quitter l'écran. */
export function useSigningLock(drawing: boolean): void {
  useEffect(() => {
    if (!drawing) return;
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => true);
    return () => subscription.remove();
  }, [drawing]);
}
