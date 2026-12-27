import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { ActivityIndicator, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ThemedView } from '@/components/themed-view';
import { Brand, Palette } from '@/constants/theme';
import { useCustomers } from '@/features/customers/hooks';
import { EmptyDashed } from '@/features/customers/list/list-ui';
import { outstandingRentals } from '@/features/dashboard/kpis';
import { UnpaidBand, UnpaidHeader, UnpaidRow, UnpaidTitleRow, type UnpaidFilter } from '@/features/dashboard/unpaid/unpaid-ui';
import { useAllPayments } from '@/features/payments/hooks';
import { useRentals } from '@/features/rentals/hooks';
import { displayName } from '@/features/vehicles/detail/names';
import { useVehicles } from '@/features/vehicles/hooks';
import { useLanguage } from '@/i18n/use-language';
import { safeBack } from '@/lib/navigation';

/** Locations non soldées : le plus gros reste à payer d'abord ; la bande sombre filtre en cours / terminées. */
export default function UnpaidScreen() {
  const { t } = useLanguage();
  const rentals = useRentals();
  const payments = useAllPayments();
  const customers = useCustomers();
  const vehicles = useVehicles();
  const [filter, setFilter] = useState<UnpaidFilter>('all');
  const items = useMemo(() => outstandingRentals(rentals.data ?? [], payments.data ?? []), [rentals.data, payments.data]);

  const running = items.filter((i) => i.rental.statut === 'en_cours').length;
  const done = items.filter((i) => i.rental.statut === 'terminee').length;
  const total = items.reduce((sum, i) => sum + i.balance, 0);
  const shown = filter === 'all' ? items : items.filter((i) => i.rental.statut === filter);
  const loading = rentals.isLoading || payments.isLoading;

  return (
    <ThemedView className="flex-1" style={{ backgroundColor: '#F2F2F0' }}>
      <SafeAreaView className="w-full flex-1" edges={['top', 'left', 'right']}>
        <UnpaidHeader count={items.length} onBack={() => safeBack()} />
        {loading ? (
          <View className="flex-1 items-center justify-center"><ActivityIndicator color={Palette.primary} /></View>
        ) : (
          <ScrollView contentContainerStyle={{ paddingBottom: 40 }}>
            <UnpaidBand total={total} running={running} done={done} filter={filter} onFilter={(f) => setFilter((cur) => (cur === f ? 'all' : f))} />
            <UnpaidTitleRow filter={filter} count={shown.length} />
            {shown.length === 0 ? (
              <View style={{ paddingHorizontal: 20 }}><EmptyDashed icon="checkmark-circle-outline" text={t('accueil.home.lists.unpaid.empty')} /></View>
            ) : (
              <View style={{ marginHorizontal: 20, borderRadius: 24, backgroundColor: Brand.white, borderWidth: 1, borderColor: Palette.border, overflow: 'hidden' }}>
                {shown.map(({ rental, balance }, i) => {
                  const customer = customers.data?.find((c) => c.id === rental.customerId);
                  const vehicle = vehicles.data?.find((v) => v.id === rental.vehicleId);
                  return (
                    <UnpaidRow
                      key={rental.id} last={i === shown.length - 1}
                      row={{
                        id: rental.id, numero: rental.numero, customer: customer?.nomComplet ?? t('locations.unknownCustomer'),
                        vehicle: vehicle ? displayName(vehicle) : t('locations.unknownVehicle'), phone: customer?.telephone ?? null,
                        balance, total: rental.prixTotal, statut: rental.statut === 'terminee' ? 'terminee' : 'en_cours',
                        endLabel: new Date(rental.dateFinPrevue).toLocaleDateString('fr-FR', { day: '2-digit', month: 'short' }),
                      }}
                      onPress={() => router.push({ pathname: '/locations/[id]', params: { id: rental.id } })}
                    />
                  );
                })}
              </View>
            )}
          </ScrollView>
        )}
      </SafeAreaView>
    </ThemedView>
  );
}
