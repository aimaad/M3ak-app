import { router, useIsFocused, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, RefreshControl, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ScreenHeader } from '@/components/screen-header';
import { useTabBarInset } from '@/hooks/use-tab-bar-inset';
import { DataTable, type DataTableColumn } from '@/components/data-table';
import { Pager } from '@/components/pager';
import { RentalStatusBadge } from '@/features/rentals/rental-status-badge';
import { useDesktopLayout } from '@/hooks/use-desktop-layout';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { useCustomers } from '@/features/customers/hooks';
import type { Customer } from '@/features/customers/types';
import { overlappingRentalIds } from '@/features/rentals/availability';
import { countRentalsByStatus, filterRentalsByStatus, type RentalStatusFilter } from '@/features/rentals/filters';
import { useRentals } from '@/features/rentals/hooks';
import { RentalCard } from '@/features/rentals/rental-card';
import { RentalStatusFilterChips } from '@/features/rentals/status-filter-chips';
import type { Rental } from '@/features/rentals/types';
import { useVehicles } from '@/features/vehicles/hooks';
import type { Vehicle } from '@/features/vehicles/types';
import { usePagination } from '@/lib/pagination';
import { useLanguage } from '@/i18n/use-language';
import { Palette } from '@/constants/theme';
import { DASHBOARD_PERIODS, filterRentalsByFocus, RENTAL_FOCUSES, type DashboardPeriod, type RentalFocus } from '@/features/dashboard/kpis';
import { useRefreshOnFocus } from '@/hooks/use-refresh-on-focus';
import { Ionicons } from '@expo/vector-icons';
import { HText, MicroLabel } from '@/features/dashboard/home-ui';
import { headerDate } from '@/features/rentals/tickets/format';
import { useNowTicker, useTicketCounts, useTicketPage } from '@/features/rentals/tickets/hooks';
import { focusQuery, parseFocus } from '@/features/rentals/tickets/focus';
import { CHIP_ORDER, EMPTY_COUNTS, pageCountOf, type TicketFilter } from '@/features/rentals/tickets/model';
import { TicketCard } from '@/features/rentals/tickets/ticket-card';
import { TicketPager } from '@/features/rentals/tickets/ticket-pager';

const EMPTY_RENTALS: Rental[] = [];

function LocationsTable() {
  // Les onglets restent montés : on recharge ces données quand l'écran redevient visible (voir use-refresh-on-focus.ts).
  useRefreshOnFocus([['rentals'], ['vehicles']]);
  const { t } = useLanguage();
  const isDesktop = useDesktopLayout();
  const tabInset = useTabBarInset();
  const rentalsQuery = useRentals();
  const vehiclesQuery = useVehicles();
  const customersQuery = useCustomers();
  const [statusFilter, setStatusFilter] = useState<RentalStatusFilter>('tous');
  // Filtre venu de l'accueil (touche sur un chiffre) : ex. ?focus=departures&period=7d. Retirable d'un geste.
  const params = useLocalSearchParams<{ focus?: string; period?: string }>();
  const [focusCleared, setFocusCleared] = useState<string | null>(null);
  const focusKey = `${params.focus ?? ''}|${params.period ?? ''}`;
  const focus = RENTAL_FOCUSES.includes(params.focus as RentalFocus) && focusCleared !== focusKey ? (params.focus as RentalFocus) : null;
  const focusPeriod: DashboardPeriod = DASHBOARD_PERIODS.includes(params.period as DashboardPeriod) ? (params.period as DashboardPeriod) : 'today';

  const rentals = rentalsQuery.data ?? EMPTY_RENTALS;
  const focused = useMemo(() => (focus ? filterRentalsByFocus(rentals, focus, focusPeriod) : rentals), [rentals, focus, focusPeriod]);
  const counts = useMemo(() => countRentalsByStatus(focused), [focused]);
  const overlapping = useMemo(() => overlappingRentalIds(rentals), [rentals]);
  const filtered = useMemo(() => filterRentalsByStatus(focused, statusFilter), [focused, statusFilter]);
  const pagination = usePagination(filtered, statusFilter);

  const vehiclesById = useMemo(() => {
    const map = new Map<string, Vehicle>();
    for (const vehicle of vehiclesQuery.data ?? []) map.set(vehicle.id, vehicle);
    return map;
  }, [vehiclesQuery.data]);

  const customersById = useMemo(() => {
    const map = new Map<string, Customer>();
    for (const customer of customersQuery.data ?? []) map.set(customer.id, customer);
    return map;
  }, [customersQuery.data]);

  const isLoading = rentalsQuery.isLoading || vehiclesQuery.isLoading || customersQuery.isLoading;

  const columns: DataTableColumn<Rental>[] = [
    { key: 'number', label: t('desktop.number'), render: (r) => <ThemedText type="smallBold">{r.numero}</ThemedText> },
    {
      key: 'vehicle',
      label: t('desktop.vehicle'),
      flex: 1.5,
      render: (r) => {
        const v = vehiclesById.get(r.vehicleId);
        return (
          <ThemedText type="small" numberOfLines={1}>
            {v ? `${v.marque} ${v.modele} · ${v.immatriculation}` : t('locations.unknownVehicle')}
          </ThemedText>
        );
      },
    },
    {
      key: 'customer',
      label: t('desktop.customer'),
      flex: 1.5,
      render: (r) => (
        <ThemedText type="small" numberOfLines={1}>
          {customersById.get(r.customerId)?.nomComplet ?? t('locations.unknownCustomer')}
        </ThemedText>
      ),
    },
    {
      key: 'period',
      label: t('desktop.period'),
      flex: 1.5,
      render: (r) => (
        <ThemedText type="small">
          {new Date(r.dateDebutPrevue).toLocaleDateString('fr-FR', { day: '2-digit', month: 'short' })} →{' '}
          {new Date(r.dateFinPrevue).toLocaleDateString('fr-FR', { day: '2-digit', month: 'short' })}
        </ThemedText>
      ),
    },
    { key: 'status', label: t('desktop.status'), render: (r) => <RentalStatusBadge status={r.statut} /> },
  ];

  return (
    <ThemedView className="flex-1">
      <SafeAreaView className="w-full flex-1" edges={['top', 'left', 'right']}>
        <ScreenHeader
          title={t('locations.title')}
          subtitle={t('locations.subtitle', { count: rentals.length })}
          right={
            <View className="flex-row items-center gap-3">
              <Pressable onPress={() => router.push('/contrats')} hitSlop={8}>
                <ThemedText type="small" themeColor="primary">
                  {t('contract.listTitle')}
                </ThemedText>
              </Pressable>
              <Pressable onPress={() => router.push('/locations/calendrier')} hitSlop={8}>
                <ThemedText type="small" themeColor="primary">
                  {t('locations.calendar.title')}
                </ThemedText>
              </Pressable>
            </View>
          }
        />

        {focus ? (
          <Pressable
            onPress={() => setFocusCleared(focusKey)}
            accessibilityRole="button"
            accessibilityLabel={t('locations.focus.clear')}
            className="mx-6 mb-3 min-h-11 flex-row items-center justify-between self-start rounded-full border border-border bg-surface ps-4 pe-3"
            style={{ gap: 8 }}
          >
            <ThemedText type="small">
              {focus === 'active' || focus === 'departures' || focus === 'returns'
                ? `${t(`locations.focus.${focus}`)} · ${t(`accueil.home.stats.${focusPeriod}`)}`
                : t(`locations.focus.${focus}`)}
            </ThemedText>
            <Ionicons name="close" size={16} color={Palette.textSecondary} />
          </Pressable>
        ) : null}

        {/* width 0 + minWidth 100 % : la rangée de pastilles défile sans jamais élargir l'écran (web). */}
        <View className="pb-4" style={{ width: 0, minWidth: '100%' }}>
          <RentalStatusFilterChips value={statusFilter} onChange={setStatusFilter} counts={counts} />
        </View>

        {isLoading ? (
          <View className="flex-1 items-center justify-center">
            <ActivityIndicator color={Palette.primary} />
            <ThemedText type="small" themeColor="textSecondary" className="mt-2">
              {t('locations.loading')}
            </ThemedText>
          </View>
        ) : rentalsQuery.isError ? (
          <View className="flex-1 items-center justify-center px-8">
            <ThemedText type="default" themeColor="textSecondary" className="text-center">
              {t('locations.loadError')}
            </ThemedText>
          </View>
        ) : (
          isDesktop ? (
            <ScrollView contentContainerClassName="px-6 pb-24">
              <DataTable
                columns={columns}
                rows={pagination.items}
                rowKey={(item) => item.id}
                onRowPress={(item) => router.push(`/locations/${item.id}`)}
                exportCsv={{ filename: 'locations', rows: filtered, cells: (r) => [r.numero, vehiclesById.get(r.vehicleId)?.immatriculation, customersById.get(r.customerId)?.nomComplet, r.dateDebutPrevue.slice(0, 10) + ' → ' + r.dateFinPrevue.slice(0, 10), t(`locations.status.${r.statut}`)] }}
                emptyLabel={rentals.length === 0 ? t('locations.emptyNone') : t('locations.empty')}
              />
              <Pager page={pagination.page} pageCount={pagination.pageCount} onChange={pagination.setPage} />
            </ScrollView>
          ) : (
          <FlatList
            data={pagination.items}
            keyExtractor={(item) => item.id}
            contentContainerClassName="gap-3 px-6" contentContainerStyle={{ paddingBottom: tabInset }}
            refreshControl={
              <RefreshControl
                refreshing={rentalsQuery.isFetching}
                onRefresh={() => void rentalsQuery.refetch()}
                tintColor={Palette.primary}
              />
            }
            renderItem={({ item }) => (
              <RentalCard
                rental={item}
                vehicle={vehiclesById.get(item.vehicleId)}
                customer={customersById.get(item.customerId)}
                onPress={() => router.push(`/locations/${item.id}`)}
                overlap={overlapping.has(item.id)}
              />
            )}
            ListFooterComponent={<Pager page={pagination.page} pageCount={pagination.pageCount} onChange={pagination.setPage} />}
            ListEmptyComponent={
              <View className="items-center pt-12">
                <ThemedText type="default" themeColor="textSecondary">
                  {rentals.length === 0 ? t('locations.emptyNone') : t('locations.empty')}
                </ThemedText>
              </View>
            }
          />
          )
        )}

      </SafeAreaView>
    </ThemedView>
  );
}

const COUNTER_FILTERS: { filter: TicketFilter; key: 'route' | 'today' | 'late'; countKey: TicketFilter }[] = [
  { filter: 'route', key: 'route', countKey: 'route' },
  { filter: 'aujourdhui', key: 'today', countKey: 'aujourdhui' },
  { filter: 'retard', key: 'late', countKey: 'retard' },
];

/** Liste mobile : billets, trois compteurs, filtres avec chiffres du serveur, 10 par page. */
function LocationsTickets() {
  useRefreshOnFocus([['rentals']]);
  const { t, language } = useLanguage();
  const tabInset = useTabBarInset();
  const [filter, setFilter] = useState<TicketFilter>('toutes');
  const [page, setPage] = useState(1);
  // Chiffre touché sur l'accueil (?focus=…&period=…) : la liste s'ouvre déjà filtrée ; un geste retire le filtre.
  const params = useLocalSearchParams<{ focus?: string; period?: string }>();
  const focusKey = `${params.focus ?? ''}|${params.period ?? ''}`;
  const [focusCleared, setFocusCleared] = useState<string | null>(null);
  const parsedFocus = parseFocus(params.focus, params.period);
  const activeFocus = parsedFocus && focusCleared !== focusKey ? parsedFocus : null;
  const focusRange = useMemo(() => (activeFocus ? focusQuery(activeFocus.focus, activeFocus.period) : null), [activeFocus?.focus, activeFocus?.period]); // eslint-disable-line react-hooks/exhaustive-deps
  const focused = useIsFocused();
  const nowMs = useNowTicker(focused, 1000);
  const counts = useTicketCounts();
  const list = useTicketPage(focusRange ? focusRange.filter : filter, page, focusRange ?? undefined);
  const c = counts.data ?? EMPTY_COUNTS;
  const total = list.data?.total ?? 0;
  const pageCount = pageCountOf(total);

  const choose = (next: TicketFilter) => { setFilter(next); setPage(1); setFocusCleared(focusKey); };

  const header = (
    <View style={{ paddingHorizontal: 24, paddingTop: 8, gap: 14, paddingBottom: 12 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <View style={{ gap: 2 }}>
          <MicroLabel color={Palette.textSecondary} size={10}>{headerDate(nowMs, language)}</MicroLabel>
          <HText font="display" weight="semibold" size={28} accessibilityRole="header">{t('locations.tickets.title')}</HText>
        </View>
        <Pressable onPress={() => router.push('/locations/calendrier')} accessibilityRole="button" accessibilityLabel={t('locations.tickets.planning')} style={{ width: 46, height: 46, borderRadius: 23, borderWidth: 1, borderColor: Palette.border, alignItems: 'center', justifyContent: 'center' }}>
          <Ionicons name="calendar-outline" size={20} color={Palette.textPrimary} />
        </Pressable>
      </View>
      <View style={{ flexDirection: 'row', gap: 6 }} accessibilityLabel={t('locations.tickets.sections')}>
        {(['rentals', 'contracts', 'calendar'] as const).map((tab) => {
          const active = tab === 'rentals';
          return (
            <Pressable
              key={tab}
              accessibilityRole="tab"
              accessibilityState={{ selected: active }}
              onPress={() => { if (tab === 'contracts') router.push('/contrats'); else if (tab === 'calendar') router.push('/locations/calendrier'); }}
              style={{ flex: 1, minHeight: 44, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: active ? Palette.textPrimary : Palette.card, borderWidth: 1, borderColor: active ? Palette.textPrimary : Palette.border }}
            >
              <HText weight="semibold" size={13} color={active ? '#FFFFFF' : Palette.textPrimary}>{t(`locations.tickets.tabs.${tab}`)}</HText>
            </Pressable>
          );
        })}
      </View>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        {COUNTER_FILTERS.map(({ filter: f, key, countKey }) => (
          <Pressable key={key} onPress={() => choose(f)} accessibilityRole="button" accessibilityLabel={`${t(`locations.tickets.counters.${key}`)} : ${c[countKey]}`} style={{ flex: 1, minHeight: 64, borderRadius: 14, borderWidth: 1, borderColor: !activeFocus && f === filter ? Palette.textPrimary : Palette.border, backgroundColor: Palette.card, padding: 10, justifyContent: 'space-between' }}>
            <HText font="display" weight="semibold" size={22} color={key === 'late' && c.retard > 0 ? '#C42B4B' : Palette.textPrimary}>{String(c[countKey])}</HText>
            <HText size={11} color={Palette.textSecondary} numberOfLines={1}>{t(`locations.tickets.counters.${key}`)}</HText>
          </Pressable>
        ))}
      </View>
      {activeFocus ? (
        <Pressable onPress={() => { setFocusCleared(focusKey); setPage(1); }} accessibilityRole="button" accessibilityLabel={t('locations.focus.clear')} style={{ minHeight: 44, flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', gap: 8, paddingStart: 14, paddingEnd: 10, borderRadius: 22, borderWidth: 1, borderColor: Palette.border, backgroundColor: Palette.card }}>
          <HText size={13}>{activeFocus.focus === 'active' || activeFocus.focus === 'departures' || activeFocus.focus === 'returns' ? `${t(`locations.focus.${activeFocus.focus}`)} · ${t(`accueil.home.stats.${activeFocus.period}`)}` : t(`locations.focus.${activeFocus.focus}`)}{list.data ? ` · ${list.data.total}` : ''}</HText>
          <Ionicons name="close" size={16} color={Palette.textSecondary} />
        </Pressable>
      ) : null}
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
        {CHIP_ORDER.map((f) => {
          const active = !activeFocus && f === filter;
          return (
            <Pressable key={f} onPress={() => choose(f)} accessibilityRole="button" accessibilityState={{ selected: active }} style={{ minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 14, borderRadius: 22, borderWidth: 1, borderColor: active ? Palette.textPrimary : Palette.border, backgroundColor: active ? Palette.textPrimary : Palette.card }}>
              <HText weight="semibold" size={13} color={active ? '#FFFFFF' : Palette.textPrimary}>{t(`locations.tickets.chips.${f}`)}</HText>
              <View style={{ minWidth: 22, paddingHorizontal: 6, height: 20, borderRadius: 10, alignItems: 'center', justifyContent: 'center', backgroundColor: active ? '#FFFFFF33' : Palette.surfaceAlt }}>
                <HText size={11} weight="semibold" color={active ? '#FFFFFF' : Palette.textPrimary}>{String(c[f])}</HText>
              </View>
            </Pressable>
          );
        })}
      </ScrollView>
    </View>
  );

  return (
    <ThemedView className="flex-1">
      <SafeAreaView className="w-full flex-1" edges={['top', 'left', 'right']}>
        <FlatList
          data={list.data?.rows ?? []}
          keyExtractor={(item) => item.id}
          ListHeaderComponent={header}
          contentContainerStyle={{ paddingBottom: tabInset }}
          refreshControl={<RefreshControl refreshing={list.isFetching && !list.isLoading} onRefresh={() => { void list.refetch(); void counts.refetch(); }} tintColor={Palette.primary} />}
          renderItem={({ item }) => (
            <View style={{ paddingHorizontal: 24 }}>
              <TicketCard row={item} nowMs={nowMs} />
            </View>
          )}
          ListFooterComponent={<View style={{ paddingHorizontal: 24 }}><TicketPager page={page} pageCount={pageCount} total={total} onChange={setPage} /></View>}
          ListEmptyComponent={
            list.isLoading ? (
              <View style={{ alignItems: 'center', paddingTop: 40 }}><ActivityIndicator color={Palette.primary} /></View>
            ) : list.isError ? (
              <View style={{ alignItems: 'center', paddingTop: 40, gap: 12 }}>
                <HText color={Palette.textSecondary}>{t('locations.tickets.loadError')}</HText>
                <Pressable onPress={() => void list.refetch()} accessibilityRole="button" style={{ minHeight: 44, paddingHorizontal: 18, borderRadius: 12, borderWidth: 1, borderColor: Palette.border, justifyContent: 'center' }}>
                  <HText weight="semibold">{t('locations.tickets.retry')}</HText>
                </Pressable>
              </View>
            ) : (
              <View style={{ marginHorizontal: 24, padding: 24, borderRadius: 18, borderWidth: 1.5, borderStyle: 'dashed', borderColor: Palette.border, alignItems: 'center', gap: 12 }}>
                <HText weight="semibold">{t('locations.tickets.empty')}</HText>
                {filter !== 'toutes' ? (
                  <Pressable onPress={() => choose('toutes')} accessibilityRole="button" style={{ minHeight: 44, paddingHorizontal: 18, borderRadius: 12, backgroundColor: Palette.textPrimary, justifyContent: 'center' }}>
                    <HText weight="semibold" color="#FFFFFF">{t('locations.tickets.seeAll')}</HText>
                  </Pressable>
                ) : null}
              </View>
            )
          }
        />
      </SafeAreaView>
    </ThemedView>
  );
}

export default function LocationsScreen() {
  const isDesktop = useDesktopLayout();
  return isDesktop ? <LocationsTable /> : <LocationsTickets />;
}
