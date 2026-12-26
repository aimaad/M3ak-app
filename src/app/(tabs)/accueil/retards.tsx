import { router } from 'expo-router';
import { useMemo } from 'react';
import { Ionicons } from '@expo/vector-icons';
import { Linking, Pressable, View } from 'react-native';

import { Brand, Palette } from '@/constants/theme';
import { HText } from '@/features/dashboard/home-ui';
import { useCustomers } from '@/features/customers/hooks';
import { lateDays, lateRentals } from '@/features/dashboard/kpis';
import { useRentals } from '@/features/rentals/hooks';
import { displayName } from '@/features/vehicles/detail/names';
import { useVehicles } from '@/features/vehicles/hooks';
import { isolatePlate } from '@/features/vehicles/plate-bidi';
import { useLanguage } from '@/i18n/use-language';

import { HomeListScreen, RowIcon } from '@/features/dashboard/home-list-screen';

/** Retours en retard : qui, quelle voiture, depuis combien de jours ; appeler le client ou facturer les jours en plus. */
export default function LateReturnsScreen() {
  const { t } = useLanguage();
  const rentals = useRentals();
  const customers = useCustomers();
  const vehicles = useVehicles();
  const now = new Date();
  const items = useMemo(() => lateRentals(rentals.data ?? [], new Date()), [rentals.data]);

  return (
    <HomeListScreen
      title={t('accueil.home.lists.late.title')}
      data={items}
      loading={rentals.isLoading}
      emptyLabel={t('accueil.home.lists.late.empty')}
      keyOf={(rental) => rental.id}
      stats={[
        { value: String(items.length), label: t('accueil.home.lists.late.kpiCount'), accent: true },
        { value: String(items.reduce((m, r) => Math.max(m, lateDays(r, now)), 0)), label: t('accueil.home.lists.late.kpiMax') },
      ]}
      emptyIcon="checkmark-circle-outline"
      renderItem={(rental) => {
        const customer = customers.data?.find((c) => c.id === rental.customerId);
        const vehicle = vehicles.data?.find((v) => v.id === rental.vehicleId);
        const phone = customer?.telephone ?? null;
        return (
          <View style={{ padding: 14, gap: 12 }}>
            <Pressable onPress={() => router.push({ pathname: '/locations/[id]', params: { id: rental.id } })} accessibilityRole="button" style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
              <RowIcon icon="alarm-outline" tone="orange" />
              <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                <HText weight="bold" size={15} color={Brand.graphite} numberOfLines={1}>{customer?.nomComplet ?? t('locations.unknownCustomer')}</HText>
                <HText size={12} color={Palette.textSecondary} numberOfLines={1}>
                  {vehicle ? `${displayName(vehicle)} · ${isolatePlate(vehicle.immatriculation)}` : t('locations.unknownVehicle')}
                </HText>
              </View>
              <View style={{ borderRadius: 12, paddingHorizontal: 10, minHeight: 26, justifyContent: 'center', backgroundColor: '#FFF3EB' }}>
                <HText weight="bold" size={11} color="#A8431A">{t('accueil.home.lists.late.by', { count: lateDays(rental, now) })}</HText>
              </View>
            </Pressable>
            <View style={{ flexDirection: 'row', gap: 10 }}>
              <Pressable onPress={() => phone && void Linking.openURL(`tel:${phone}`)} disabled={!phone} accessibilityRole="button" style={{ flex: 1, minHeight: 46, borderRadius: 23, backgroundColor: '#CA531D', flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, opacity: phone ? 1 : 0.4 }}>
                <Ionicons name="call" size={16} color={Brand.white} />
                <HText weight="bold" size={13} color={Brand.white}>{phone ? t('accueil.home.lists.late.call') : t('accueil.home.lists.late.noPhone')}</HText>
              </Pressable>
              <Pressable onPress={() => router.push({ pathname: '/locations/[id]', params: { id: rental.id } })} accessibilityRole="button" style={{ flex: 1, minHeight: 46, borderRadius: 23, backgroundColor: '#212528', alignItems: 'center', justifyContent: 'center' }}>
                <HText weight="bold" size={13} color={Brand.white}>{t('accueil.home.lists.late.bill')}</HText>
              </Pressable>
            </View>
          </View>
        );
      }}
    />
  );
}
