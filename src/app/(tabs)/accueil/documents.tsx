import { router } from 'expo-router';
import { useMemo } from 'react';
import { Ionicons } from '@expo/vector-icons';
import { Pressable, View } from 'react-native';

import { Brand, Palette } from '@/constants/theme';
import { HText } from '@/features/dashboard/home-ui';
import { customerDocumentAlerts } from '@/features/customers/document-alerts';
import { useCustomers } from '@/features/customers/hooks';
import { documentListAlerts, vehicleDocumentAlerts } from '@/features/vehicles/document-alerts';
import { useVehicles } from '@/features/vehicles/hooks';
import type { ExpiryUrgency } from '@/lib/expiry';
import { useLanguage } from '@/i18n/use-language';

import { HomeListScreen, RowIcon } from '@/features/dashboard/home-list-screen';

type Item = { key: string; name: string; expiresAt: string; urgency: Exclude<ExpiryUrgency, 'ok'>; href: `/clients/${string}` | `/flotte/${string}` };

/** Documents (clients et véhicules) expirés ou bientôt expirés : un toucher ouvre la fiche pour mettre à jour. */
export default function DocumentsScreen() {
  const { t, language } = useLanguage();
  const customers = useCustomers();
  const vehicles = useVehicles();
  const items: Item[] = useMemo(() => {
    const fromCustomers = customerDocumentAlerts(customers.data ?? []).map((a) => ({
      key: `c-${a.customerId}-${a.type}`,
      name: a.customerName,
      expiresAt: a.expiresAt,
      urgency: a.urgency,
      href: `/clients/${a.customerId}` as const,
    }));
    const fromVehicles = documentListAlerts(vehicleDocumentAlerts(vehicles.data ?? [])).map((a) => ({
      key: `v-${a.vehicleId}-${a.type}`,
      name: a.vehicleLabel,
      expiresAt: a.expiresAt,
      urgency: a.urgency,
      href: `/flotte/${a.vehicleId}` as const,
    }));
    return [...fromCustomers, ...fromVehicles].sort((a, b) => a.expiresAt.localeCompare(b.expiresAt));
  }, [customers.data, vehicles.data]);
  const locale = language === 'ar' ? 'ar-MA' : 'fr-FR';

  return (
    <HomeListScreen
      title={t('accueil.home.lists.documents.title')}
      data={items}
      loading={customers.isLoading || vehicles.isLoading}
      emptyLabel={t('accueil.home.lists.documents.empty')}
      keyOf={(item) => item.key}
      stats={[
        { value: String(items.filter((i) => i.urgency === 'expire').length), label: t('accueil.home.lists.documents.kpiExpired'), accent: true },
        { value: String(items.filter((i) => i.urgency !== 'expire').length), label: t('accueil.home.lists.documents.kpiSoon') },
      ]}
      emptyIcon="document-text-outline"
      renderItem={(item) => (
        <Pressable onPress={() => router.push(item.href)} accessibilityRole="button" style={{ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14 }}>
          <RowIcon icon={item.href.startsWith('/clients') ? 'person-outline' : 'car-outline'} tone={item.urgency === 'expire' ? 'orange' : 'grey'} />
          <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
            <HText weight="bold" size={15} color={Brand.graphite} numberOfLines={1}>{item.name}</HText>
            <HText size={12} color={item.urgency === 'expire' ? '#A8431A' : Palette.textSecondary}>
              {t(item.urgency === 'expire' ? 'accueil.home.lists.documents.expired' : 'accueil.home.lists.documents.soon', {
                date: new Date(item.expiresAt).toLocaleDateString(locale, { day: '2-digit', month: 'short', year: 'numeric' }),
              })}
            </HText>
          </View>
          <Ionicons name="chevron-forward" size={16} color={Palette.textMuted} />
        </Pressable>
      )}
    />
  );
}
