import { router } from 'expo-router';
import { ScrollView } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ScreenHeader } from '@/components/screen-header';
import { HText } from '@/features/dashboard/home-ui';
import { ManualCard, ScanCard } from '@/features/customers/list/scan-card';
import { Palette } from '@/constants/theme';
import { ThemedView } from '@/components/themed-view';
import { setCustomerCreationDraft } from '@/features/customers/customer-creation-draft';
import { useOcrSettings } from '@/features/ocr/hooks';
import { OcrInactiveNotice } from '@/features/ocr/ocr-inactive-notice';
import { EMPTY_CREATION_DRAFT } from '@/features/customers/licence-ocr';
import { useLanguage } from '@/i18n/use-language';

/** Point d'entrée de « Ajouter un client » : scanner le permis (mis en avant) ou saisir à la main. */
export default function NouveauClientChoixScreen() {
  const { t } = useLanguage();
  const { availability } = useOcrSettings();
  function goManual() {
    setCustomerCreationDraft(EMPTY_CREATION_DRAFT);
    router.push('/clients/nouveau/formulaire');
  }

  return (
    <ThemedView className="flex-1" style={{ backgroundColor: '#F2F2F0' }}>
      <SafeAreaView className="w-full flex-1" edges={['top', 'left', 'right']}>
        <ScreenHeader title={t('customer.form.newTitle')} showBack />
        <ScrollView contentContainerClassName="gap-4 px-6 pb-10">
          <HText size={14} color={Palette.textSecondary}>{t('customer.create.subtitle')}</HText>
          <ScanCard disabled={availability !== 'active'} onScan={() => router.push('/clients/nouveau/scan')} notice={<OcrInactiveNotice availability={availability} />} />
          <ManualCard onPress={goManual} />
        </ScrollView>
      </SafeAreaView>
    </ThemedView>
  );
}
