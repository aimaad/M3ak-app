// Garde des écrans des parcours de départ et de retour : un écran n'a de sens que pour une location dans le bon état. Sans cette garde, un ancien lien, une
// notification ou un retour en arrière rouvrait par exemple « Signature du départ » pour une location déjà partie, ou « Clôture » pour une location annulée ;
// et une location introuvable (supprimée, d'une autre agence) laissait un cercle de chargement tourner pour toujours.
import { router } from 'expo-router';
import { useEffect, type ReactNode } from 'react';
import { ActivityIndicator, View } from 'react-native';

import { Button } from '@/components/button';
import { ThemedText } from '@/components/themed-text';
import { Palette } from '@/constants/theme';
import { useLanguage } from '@/i18n/use-language';

import { useRental } from './hooks';
import type { RentalStatus } from './types';

/** `true` si l'écran peut s'afficher pour cet état ; `null` tant que l'état n'est pas connu. */
export const statusAllowed = (status: RentalStatus | undefined, allowed: readonly RentalStatus[]): boolean | null => (status === undefined ? null : allowed.includes(status));

export function RentalGate({ id, allowed, children }: { id: string | undefined; allowed: readonly RentalStatus[]; children: ReactNode }) {
  const { t } = useLanguage();
  const { data: rental, isFetched, isError } = useRental(id);
  const permitted = statusAllowed(rental?.statut, allowed);

  // Mauvais état : on retourne à la fiche de la location, qui propose toujours la bonne étape (et on retire de la pile l'écran du parcours).
  useEffect(() => {
    if (permitted === false && id) router.dismissTo({ pathname: '/locations/[id]', params: { id } });
  }, [permitted, id]);

  if (permitted === true) return <>{children}</>;
  const missing = isFetched && !rental;
  if (missing || isError) {
    return (
      <View className="flex-1 items-center justify-center gap-4 bg-background px-8">
        <ThemedText type="default" themeColor="textSecondary" className="text-center">{isError ? t('locations.loadError') : t('locations.notFound')}</ThemedText>
        <Button label={t('common.back')} variant="secondary" onPress={() => (router.canGoBack() ? router.back() : router.replace('/locations'))} />
      </View>
    );
  }
  return (
    <View className="flex-1 items-center justify-center bg-background">
      <ActivityIndicator color={Palette.primary} />
    </View>
  );
}
