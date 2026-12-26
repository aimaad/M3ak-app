import { Ionicons } from '@expo/vector-icons';
import type { ReactNode } from 'react';
import { ActivityIndicator, Pressable, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router } from 'expo-router';

import { ThemedView } from '@/components/themed-view';
import { Brand, Palette } from '@/constants/theme';
import { EmptyDashed } from '@/features/customers/list/list-ui';
import { HText } from '@/features/dashboard/home-ui';
import { useLanguage } from '@/i18n/use-language';

const INK = '#212528';
const ORANGE = '#EC7A45';

export type HomeListStat = { value: string; label: string; accent?: boolean };

/**
 * Squelette des écrans de liste ouverts depuis l'accueil (retards, véhicules à l'arrêt, documents) : bouton retour rond, titre,
 * bande sombre de chiffres, puis une seule carte blanche dont chaque ligne est fournie par `renderItem`.
 */
export function HomeListScreen<T>({
  title, subtitle, stats, data, loading, emptyLabel, emptyIcon = 'checkmark-circle-outline', keyOf, renderItem,
}: {
  title: string;
  subtitle?: string;
  stats?: HomeListStat[];
  data: T[];
  loading: boolean;
  emptyLabel: string;
  emptyIcon?: keyof typeof Ionicons.glyphMap;
  keyOf: (item: T) => string;
  renderItem: (item: T, last: boolean) => ReactNode;
}) {
  const { t } = useLanguage();
  return (
    <ThemedView className="flex-1" style={{ backgroundColor: '#F2F2F0' }}>
      <SafeAreaView className="w-full flex-1" edges={['top', 'left', 'right']}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 20, paddingTop: 10, paddingBottom: 14 }}>
          <Pressable onPress={() => router.back()} accessibilityRole="button" accessibilityLabel={t('common.back')} style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: Brand.white, borderWidth: 1, borderColor: Palette.border, alignItems: 'center', justifyContent: 'center' }}>
            <Ionicons name="chevron-back" size={20} color={Brand.graphite} />
          </Pressable>
          <View style={{ flex: 1, minWidth: 0 }}>
            <HText font="display" weight="bold" size={26} color={Brand.graphite} numberOfLines={2}>{title}</HText>
            {subtitle ? <HText size={13} color={Palette.textSecondary}>{subtitle}</HText> : null}
          </View>
        </View>
        {loading ? (
          <View className="flex-1 items-center justify-center"><ActivityIndicator color={Palette.primary} /></View>
        ) : (
          <ScrollView contentContainerStyle={{ gap: 16, paddingBottom: 40 }}>
            {stats && stats.length > 0 ? (
              <View style={{ marginHorizontal: 20, borderRadius: 22, backgroundColor: INK, flexDirection: 'row' }}>
                {stats.map((s) => (
                  <View key={s.label} style={{ flex: 1, minHeight: 84, padding: 14, gap: 4 }}>
                    <HText font="display" weight="bold" size={26} color={s.accent ? ORANGE : Brand.white} numberOfLines={1} adjustsFontSizeToFit>{s.value}</HText>
                    <HText size={12} color="rgba(255,255,255,0.7)">{s.label}</HText>
                  </View>
                ))}
              </View>
            ) : null}
            {data.length === 0 ? (
              <View style={{ paddingHorizontal: 20 }}><EmptyDashed icon={emptyIcon} text={emptyLabel} /></View>
            ) : (
              <View style={{ marginHorizontal: 20, borderRadius: 24, backgroundColor: Brand.white, borderWidth: 1, borderColor: Palette.border, overflow: 'hidden' }}>
                {data.map((item, i) => (
                  <View key={keyOf(item)} style={{ borderBottomWidth: i === data.length - 1 ? 0 : 1, borderBottomColor: '#EEEEEC' }}>
                    {renderItem(item, i === data.length - 1)}
                  </View>
                ))}
              </View>
            )}
          </ScrollView>
        )}
      </SafeAreaView>
    </ThemedView>
  );
}

/** Pastille ronde d'icône des lignes de liste. */
export function RowIcon({ icon, tone = 'grey' }: { icon: keyof typeof Ionicons.glyphMap; tone?: 'grey' | 'orange' }) {
  return (
    <View style={{ width: 44, height: 44, borderRadius: 14, backgroundColor: tone === 'orange' ? '#FFF3EB' : '#F0F0EE', alignItems: 'center', justifyContent: 'center' }}>
      <Ionicons name={icon} size={20} color={tone === 'orange' ? '#CA531D' : Palette.textSecondary} />
    </View>
  );
}
