import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Pressable, View } from 'react-native';

import { Brand, Palette } from '@/constants/theme';
import { MONO } from '@/features/customers/list/list-ui';
import { HText } from '@/features/dashboard/home-ui';
import { useDashboardMetrics } from '@/features/dashboard/hooks';
import { usePersistedPeriod } from '@/features/dashboard/use-persisted-period';
import { useVehicles } from '@/features/vehicles/hooks';
import { isolatePlate } from '@/features/vehicles/plate-bidi';
import { useLanguage } from '@/i18n/use-language';

import { HomeListScreen, RowIcon } from '@/features/dashboard/home-list-screen';

/** Véhicules sans aucune location sur la période choisie à l'accueil. */
export default function StoppedVehiclesScreen() {
  const { t } = useLanguage();
  const [period] = usePersistedPeriod();
  const { metrics, isLoading } = useDashboardMetrics(period);
  const vehicles = useVehicles();

  return (
    <HomeListScreen
      title={t('accueil.home.lists.stopped.title')}
      subtitle={`${t('accueil.home.lists.stopped.subtitle')} · ${t(`accueil.home.stats.${period}`)}`}
      data={metrics.stopped}
      loading={isLoading}
      emptyLabel={t('accueil.home.lists.stopped.empty')}
      keyOf={(item) => item.vehicleId}
      stats={[{ value: String(metrics.stopped.length), label: t('accueil.home.lists.stopped.kpi'), accent: true }]}
      emptyIcon="car-outline"
      renderItem={(item) => {
        const vehicle = vehicles.data?.find((v) => v.id === item.vehicleId);
        return (
          <Pressable onPress={() => router.push({ pathname: '/flotte/[id]', params: { id: item.vehicleId } })} accessibilityRole="button" style={{ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14 }}>
            <RowIcon icon="car-outline" />
            <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
              <HText weight="bold" size={15} color={Brand.graphite} numberOfLines={1}>{item.label}</HText>
              {vehicle ? <HText size={12} color={Palette.textSecondary} style={{ fontFamily: MONO }}>{isolatePlate(vehicle.immatriculation)}</HText> : null}
            </View>
            <Ionicons name="chevron-forward" size={16} color={Palette.textMuted} />
          </Pressable>
        );
      }}
    />
  );
}
