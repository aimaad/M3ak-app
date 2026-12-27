import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, RefreshControl, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { usePullRefresh } from '@/hooks/use-pull-refresh';
import { useTabBarInset } from '@/hooks/use-tab-bar-inset';
import { Pager } from '@/components/pager';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { duplicateNameIds, expiringSoonCustomers, missingIdentity } from '@/features/customers/list-alerts';
import { CustomerRow, EmptyDashed, ListHeader, ListTitleRow, SearchRow, StatBand, type ListMode } from '@/features/customers/list/list-ui';
import {
  countActive,
  countArchived,
  countExpiringSoonDocuments,
  DEFAULT_CUSTOMER_FILTERS,
  filterCustomers,
  type CustomerFilters,
} from '@/features/customers/filters';
import { useCustomers } from '@/features/customers/hooks';
import { CUSTOMER_TYPES } from '@/features/customers/types';
import type { Customer, CustomerType } from '@/features/customers/types';
import { DataTable, type DataTableColumn } from '@/components/data-table';
import { useDesktopLayout } from '@/hooks/use-desktop-layout';
import { usePagination } from '@/lib/pagination';
import { useLanguage } from '@/i18n/use-language';
import { Palette, Brand } from '@/constants/theme';
import { useRefreshOnFocus } from '@/hooks/use-refresh-on-focus';

const EMPTY_CUSTOMERS: Customer[] = [];

export default function ClientsScreen() {
  // Les onglets restent montés : on recharge ces données quand l'écran redevient visible (voir use-refresh-on-focus.ts).
  useRefreshOnFocus([['customers']]);
  const { t } = useLanguage();
  const isDesktop = useDesktopLayout();
  const tabInset = useTabBarInset();
  const customersQuery = useCustomers();
  const pull = usePullRefresh(() => customersQuery.refetch());
  const [filters, setFilters] = useState<CustomerFilters>(DEFAULT_CUSTOMER_FILTERS);
  const [showFilters, setShowFilters] = useState(false);

  const customers = customersQuery.data ?? EMPTY_CUSTOMERS;
  const active = useMemo(() => countActive(customers), [customers]);
  const archived = useMemo(() => countArchived(customers), [customers]);
  const expiringDocs = useMemo(() => countExpiringSoonDocuments(customers), [customers]);
  const [mode, setMode] = useState<ListMode>('active');
  const sameNames = useMemo(() => duplicateNameIds(customers), [customers]);
  const filtered = useMemo(
    () => (mode === 'expiring'
      ? filterCustomers(expiringSoonCustomers(customers), { ...filters, includeArchived: false })
      : filterCustomers(customers, { ...filters, includeArchived: mode === 'archived' })),
    [customers, filters, mode],
  );
  const pagination = usePagination(filtered, filters);

  const columns: DataTableColumn<Customer>[] = [
    {
      key: 'name',
      label: t('customer.fields.nomComplet'),
      flex: 2,
      render: (c) => (
        <ThemedText type="smallBold" numberOfLines={1}>
          {c.nomComplet}
        </ThemedText>
      ),
    },
    { key: 'type', label: t('customer.sections.type'), render: (c) => <ThemedText type="small">{t(`customer.type.${c.typeClient}`)}</ThemedText> },
    { key: 'phone', label: t('customer.fields.telephone'), render: (c) => <ThemedText type="small">{c.telephone ?? '—'}</ThemedText> },
    {
      key: 'email',
      label: t('customer.fields.email'),
      flex: 1.5,
      render: (c) => (
        <ThemedText type="small" numberOfLines={1}>
          {c.email ?? '—'}
        </ThemedText>
      ),
    },
    { key: 'cin', label: t('customer.fields.cin'), render: (c) => <ThemedText type="small">{c.cinOuPasseport ?? '—'}</ThemedText> },
    { key: 'city', label: t('customer.fields.ville'), render: (c) => <ThemedText type="small">{c.ville ?? '—'}</ThemedText> },
    {
      key: 'status',
      label: t('desktop.status'),
      render: (c) => (
        <ThemedText type="small" themeColor={c.archivedAt ? 'textSecondary' : 'primary'}>
          {c.archivedAt ? t('customer.archivedBadge') : t('desktop.active')}
        </ThemedText>
      ),
    },
  ];

  return (
    <ThemedView className="flex-1" style={{ backgroundColor: '#F2F2F0' }}>
      <SafeAreaView className="w-full flex-1" edges={['top', 'left', 'right']}>
        <ListHeader count={active} onAdd={() => router.push('/clients/nouveau')} />
        <StatBand active={active} archived={archived} expiring={expiringDocs} mode={mode} onMode={setMode} />
        <SearchRow value={filters.query} onChange={(v) => setFilters((prev) => ({ ...prev, query: v }))} onFilters={() => setShowFilters((prev) => !prev)} filtersOpen={showFilters} />
        {showFilters ? (
          <View className="gap-1.5 px-6 pt-3">
            <ThemedText type="small" themeColor="textSecondary">
              {t('customer.sections.type')}
            </ThemedText>
            <View className="flex-row flex-wrap gap-2">
              {(['tous', ...CUSTOMER_TYPES] as (CustomerType | 'tous')[]).map((type) => {
                const on = filters.typeClient === type;
                return (
                  <Pressable key={type} onPress={() => setFilters((prev) => ({ ...prev, typeClient: type }))} accessibilityRole="button" accessibilityState={{ selected: on }} className={`rounded-full border px-4 py-2 ${on ? 'border-graphite bg-graphite' : 'border-border bg-card'}`}>
                    <ThemedText type="small" style={{ color: on ? Brand.white : Palette.textPrimary }}>{type === 'tous' ? t('flotte.status.tous') : t(`customer.type.${type}`)}</ThemedText>
                  </Pressable>
                );
              })}
            </View>
          </View>
        ) : null}
        <ListTitleRow mode={mode} onToggleArchived={() => setMode((m) => (m === 'archived' ? 'active' : 'archived'))} />

        {customersQuery.isLoading ? (
          <View className="flex-1 items-center justify-center">
            <ActivityIndicator color={Palette.primary} />
            <ThemedText type="small" themeColor="textSecondary" className="mt-2">
              {t('clients.loading')}
            </ThemedText>
          </View>
        ) : customersQuery.isError ? (
          <View className="flex-1 items-center justify-center px-8">
            <ThemedText type="default" themeColor="textSecondary" className="text-center">
              {t('clients.loadError')}
            </ThemedText>
          </View>
        ) : (
          isDesktop ? (
            <ScrollView contentContainerClassName="px-6 pb-24">
              <DataTable
                columns={columns}
                rows={pagination.items}
                rowKey={(item) => item.id}
                onRowPress={(item) => router.push(`/clients/${item.id}`)}
                exportCsv={{ filename: 'clients', rows: filtered, cells: (c) => [c.nomComplet, t(`customer.type.${c.typeClient}`), c.telephone, c.email, c.cinOuPasseport, c.ville, c.archivedAt ? t('customer.archivedBadge') : t('desktop.active')] }}
                emptyLabel={customers.length === 0 ? t('clients.emptyNone') : t('clients.empty')}
              />
              <Pager page={pagination.page} pageCount={pagination.pageCount} onChange={pagination.setPage} />
            </ScrollView>
          ) : (
          <FlatList
            data={pagination.items}
            keyExtractor={(item) => item.id}
            contentContainerStyle={{ paddingBottom: tabInset }}
            refreshControl={
              <RefreshControl
                refreshing={pull.refreshing}
                onRefresh={pull.onRefresh}
                tintColor={Palette.primary}
              />
            }
            renderItem={({ item, index }) => (
              <View style={{ marginHorizontal: 20, backgroundColor: Brand.white, borderColor: Palette.border, borderLeftWidth: 1, borderRightWidth: 1, borderTopWidth: index === 0 ? 1 : 0, borderBottomWidth: index === pagination.items.length - 1 ? 1 : 0, borderTopLeftRadius: index === 0 ? 24 : 0, borderTopRightRadius: index === 0 ? 24 : 0, borderBottomLeftRadius: index === pagination.items.length - 1 ? 24 : 0, borderBottomRightRadius: index === pagination.items.length - 1 ? 24 : 0, overflow: 'hidden' }}>
                <CustomerRow customer={item} sameName={sameNames.has(item.id)} noIdentity={missingIdentity(item)} last={index === pagination.items.length - 1} onPress={() => router.push(`/clients/${item.id}`)} />
              </View>
            )}
            ListFooterComponent={<Pager page={pagination.page} pageCount={pagination.pageCount} onChange={pagination.setPage} />}
            ListEmptyComponent={
              customers.length === 0 || filters.query ? (
                <View className="items-center pt-12">
                  <ThemedText type="default" themeColor="textSecondary">
                    {customers.length === 0 ? t('clients.emptyNone') : t('clients.empty')}
                  </ThemedText>
                </View>
              ) : (
                <EmptyDashed icon={mode === 'archived' ? 'archive-outline' : 'document-text-outline'} text={t(`clients.emptyMode.${mode}`)} />
              )
            }
          />
          )
        )}

      </SafeAreaView>
    </ThemedView>
  );
}
