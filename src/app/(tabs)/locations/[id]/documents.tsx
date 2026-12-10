import { router, useLocalSearchParams } from 'expo-router';
import { ActivityIndicator, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Button } from '@/components/button';
import { ScreenHeader } from '@/components/screen-header';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Palette } from '@/constants/theme';
import { useContractForRental } from '@/features/contracts/hooks';
import { useRental } from '@/features/rentals/hooks';
import { useLanguage } from '@/i18n/use-language';

/** Écran « Documents » de la fiche (provisoire : contrat et nouveau lien ; la page complète arrive à l'étape « Documents »). */
export default function DocumentsScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t } = useLanguage();
  const { data: rental } = useRental(id);
  const { data: contract } = useContractForRental(rental?.id);
  return (
    <ThemedView className="flex-1">
      <SafeAreaView className="w-full flex-1" edges={['top', 'left', 'right']}>
        <ScreenHeader title={t('locations.fiche.actions.documents')} subtitle={rental?.numero} showBack />
        {rental ? (
          <ScrollView contentContainerClassName="gap-3 px-6 pb-10">
            {contract ? <Button label={t('departure.dossier.list.documents')} variant="secondary" onPress={() => router.push(`/contrats/${contract.id}`)} /> : <ThemedText type="small" themeColor="textSecondary">{t('locations.fiche.contract.toSignHint')}</ThemedText>}
            {rental.statut === 'en_cours' && contract ? <Button variant="secondary" label={t('departure.dossier.newLink')} onPress={() => router.push({ pathname: '/depart/[id]/demarree', params: { id: rental.id } })} /> : null}
          </ScrollView>
        ) : (
          <View className="flex-1 items-center justify-center"><ActivityIndicator color={Palette.primary} /></View>
        )}
      </SafeAreaView>
    </ThemedView>
  );
}
