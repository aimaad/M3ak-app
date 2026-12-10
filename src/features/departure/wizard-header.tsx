import { Pressable, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Brand, Palette } from '@/constants/theme';
import { isRTL } from '@/i18n';
import { useLanguage } from '@/i18n/use-language';
import { safeBack } from '@/lib/navigation';

import type { DepartStepKey } from './flow';

const STEPS: DepartStepKey[] = ['documents', 'etat', 'signature'];

/** En-tête commun des 3 écrans du départ : retour, « Départ », voiture et client, et les 3 segments. */
export function WizardHeader({ current, subtitle, onBack }: { current: DepartStepKey; subtitle: string; onBack?: () => void }) {
  const { t, language } = useLanguage();
  const index = STEPS.indexOf(current);
  return (
    <View className="gap-3 px-5 pb-2 pt-2">
      <View className="flex-row items-center gap-3">
        <Pressable onPress={onBack ?? (() => safeBack())} accessibilityLabel={t('common.back')} className="h-11 w-11 items-center justify-center rounded-full border border-border bg-card">
          <ThemedText type="smallBold">{isRTL(language) ? '>' : '<'}</ThemedText>
        </Pressable>
        <View className="flex-1">
          <ThemedText type="subtitle" style={{ fontSize: 19 }}>{t('departure.title')}</ThemedText>
          <ThemedText type="small" themeColor="textSecondary" numberOfLines={1}>{subtitle}</ThemedText>
        </View>
      </View>
      <View className="flex-row gap-1.5">
        {STEPS.map((key, i) => (
          <View key={key} className="flex-1 gap-1.5">
            <View style={{ height: 4, borderRadius: 2, backgroundColor: i <= index ? Brand.orange : Palette.border }} />
            <ThemedText type="small" style={{ fontSize: 11, fontWeight: i === index ? '700' : '600' }} themeColor={i === index ? undefined : 'textSecondary'}>{t(`departure.steps.${key}`)}</ThemedText>
          </View>
        ))}
      </View>
    </View>
  );
}
