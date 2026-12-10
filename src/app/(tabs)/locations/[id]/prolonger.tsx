import { useLocalSearchParams } from 'expo-router';
import { ActivityIndicator, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ScreenHeader } from '@/components/screen-header';
import { ThemedView } from '@/components/themed-view';
import { Palette } from '@/constants/theme';
import { ExtendRentalForm } from '@/features/rentals/extend-rental-form';
import { useRental } from '@/features/rentals/hooks';
import { useLanguage } from '@/i18n/use-language';

/** Écran « Prolonger » de la fiche (le formulaire de prolongation existant ; l'écran complet des avenants le remplacera à l'étape suivante). */
export default function ExtendScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t } = useLanguage();
  const { data: rental } = useRental(id);
  return (
    <ThemedView className="flex-1">
      <SafeAreaView className="w-full flex-1" edges={['top', 'left', 'right']}>
        <ScreenHeader title={t('locations.extend.title')} subtitle={rental?.numero} showBack />
        {rental ? (
          <ScrollView contentContainerClassName="gap-4 px-6 pb-10"><ExtendRentalForm rental={rental} /></ScrollView>
        ) : (
          <View className="flex-1 items-center justify-center"><ActivityIndicator color={Palette.primary} /></View>
        )}
      </SafeAreaView>
    </ThemedView>
  );
}
