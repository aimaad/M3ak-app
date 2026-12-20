import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, ScrollView, View } from 'react-native';
import { Calendar, type DateData } from 'react-native-calendars';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Card } from '@/components/card';
import { ScreenHeader } from '@/components/screen-header';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Shadows, Palette, Brand } from '@/constants/theme';
import { useCustomers } from '@/features/customers/hooks';
import type { Customer } from '@/features/customers/types';
import { RENTAL_STATUS_FILTERS, type RentalStatusFilter } from '@/features/rentals/filters';
import { useRentals } from '@/features/rentals/hooks';
import { setCalendarLocale } from '@/features/rentals/calendar-locale';
import { overlappingRentalIds, vehicleAvailability } from '@/features/rentals/availability';
import { localDayKey, nextBookingStart, nextPeriod, periodRange } from '@/features/rentals/planning';
import { OverlapBadge } from '@/features/rentals/overlap-badge';
import { CALENDAR_THEME } from '@/features/rentals/calendar-theme';
import { RENTAL_STATUS_STYLES, RentalStatusBadge } from '@/features/rentals/rental-status-badge';
import type { Rental } from '@/features/rentals/types';
import { displayName } from '@/features/vehicles/detail/names';
import { useVehicles } from '@/features/vehicles/hooks';
import { isolatePlate } from '@/features/vehicles/plate-bidi';
import type { Vehicle } from '@/features/vehicles/types';
import { useLanguage } from '@/i18n/use-language';

function toDateKey(iso: string): string {
  return iso.slice(0, 10);
}

function eachDayInRange(startISO: string, endISO: string): string[] {
  const days: string[] = [];
  const cursor = new Date(`${toDateKey(startISO)}T00:00:00Z`);
  const end = new Date(`${toDateKey(endISO)}T00:00:00Z`);
  while (cursor <= end) {
    days.push(cursor.toISOString().slice(0, 10));
    cursor.setUTCDate(cursor.getUTCDate() + 1);
  }
  return days;
}

function formatDay(iso: string): string {
  return new Date(iso).toLocaleDateString('fr-FR', { day: '2-digit', month: 'short' });
}

export default function CalendrierScreen() {
  const { t, language } = useLanguage();
  setCalendarLocale(language);
  const rentalsQuery = useRentals();
  const vehiclesQuery = useVehicles();
  const customersQuery = useCustomers();

  const [statusFilter, setStatusFilter] = useState<RentalStatusFilter>('tous');
  const [vehicleFilter, setVehicleFilter] = useState<string | 'tous'>('tous');
  // Période choisie (une touche = un jour, deux touches = une période). Sans choix : aujourd'hui pour les voitures libres, tout pour les locations.
  const [period, setPeriod] = useState<{ start: string; end: string } | null>(null);
  const [tab, setTab] = useState<'free' | 'rentals'>('free');
  const [today] = useState(() => localDayKey(new Date()));

  const vehiclesById = useMemo(() => {
    const map = new Map<string, Vehicle>();
    for (const v of vehiclesQuery.data ?? []) map.set(v.id, v);
    return map;
  }, [vehiclesQuery.data]);

  const customersById = useMemo(() => {
    const map = new Map<string, Customer>();
    for (const c of customersQuery.data ?? []) map.set(c.id, c);
    return map;
  }, [customersQuery.data]);

  const filteredRentals = useMemo(() => {
    return (rentalsQuery.data ?? []).filter((r) => {
      if (statusFilter !== 'tous' && r.statut !== statusFilter) return false;
      if (vehicleFilter !== 'tous' && r.vehicleId !== vehicleFilter) return false;
      return true;
    });
  }, [rentalsQuery.data, statusFilter, vehicleFilter]);

  const overlapping = useMemo(() => overlappingRentalIds(rentalsQuery.data ?? []), [rentalsQuery.data]);

  const daysWithBookings = useMemo(() => {
    const map = new Map<string, Rental[]>();
    for (const rental of filteredRentals) {
      for (const day of eachDayInRange(rental.dateDebutPrevue, rental.dateFinPrevue)) {
        const list = map.get(day) ?? [];
        list.push(rental);
        map.set(day, list);
      }
    }
    return map;
  }, [filteredRentals]);

  const markedDates = useMemo(() => {
    const marks: Record<string, object> = {};
    for (const [day, rentals] of daysWithBookings.entries()) {
      // Un point par statut présent ce jour-là (3 au plus), de la couleur du statut.
      const statuses = [...new Set(rentals.map((rental) => rental.statut))].slice(0, 3);
      marks[day] = { dots: statuses.map((status) => ({ key: status, color: RENTAL_STATUS_STYLES[status].dot })) };
    }
    const from = period?.start ?? today;
    const to = period?.end ?? today;
    for (const day of eachDayInRange(from, to)) {
      const edge = day === from || day === to;
      marks[day] = { ...(marks[day] ?? {}), selected: true, selectedColor: edge ? Palette.primary : '#F4C2A8' };
    }
    return marks;
  }, [daysWithBookings, period, today]);

  const legendStatuses = useMemo(
    () => RENTAL_STATUS_FILTERS.filter((status): status is Exclude<RentalStatusFilter, 'tous' | 'reservee'> => status !== 'tous' && status !== 'reservee'),
    []
  );

  const allRentals = useMemo(() => rentalsQuery.data ?? [], [rentalsQuery.data]);
  const fromDay = period?.start ?? today;
  const toDay = period?.end ?? today;
  const range = useMemo(() => periodRange(fromDay, toDay), [fromDay, toDay]);

  const visibleRentals = useMemo(() => {
    const list = period
      ? filteredRentals.filter((r) => r.dateDebutPrevue.slice(0, 10) <= period.end && r.dateFinPrevue.slice(0, 10) >= period.start)
      : filteredRentals;
    return [...list].sort((a, b) => a.dateDebutPrevue.localeCompare(b.dateDebutPrevue));
  }, [period, filteredRentals]);

  // Voitures libres sur la période choisie (même règle que l'assistant de nouvelle location) et celles qui ne le sont pas, avec la raison.
  const availability = useMemo(
    () => vehicleAvailability((vehiclesQuery.data ?? []).filter((v) => !v.archivedAt), allRentals, range),
    [vehiclesQuery.data, allRentals, range]
  );

  const isLoading = rentalsQuery.isLoading || vehiclesQuery.isLoading || customersQuery.isLoading;

  return (
    <ThemedView className="flex-1">
      <SafeAreaView className="w-full flex-1" edges={['top', 'left', 'right']}>
        <ScreenHeader
          title={t('locations.calendar.title')}
          showBack
          right={
            <Pressable onPress={() => router.dismissTo('/locations')} hitSlop={8}>
              <ThemedText type="small" themeColor="primary">
                {t('locations.calendar.viewList')}
              </ThemedText>
            </Pressable>
          }
        />

        <View className="flex-row gap-2 px-6 pb-3">
          {(['free', 'rentals'] as const).map((key) => (
            <Pressable key={key} onPress={() => setTab(key)} accessibilityRole="tab" accessibilityState={{ selected: tab === key }}
              className={`min-h-11 flex-1 items-center justify-center rounded-full border ${tab === key ? 'border-graphite bg-graphite' : 'border-border bg-card'}`}>
              <ThemedText type="smallBold" style={{ color: tab === key ? Brand.white : Palette.textPrimary }}>{t(key === 'free' ? 'locations.calendar.tabFree' : 'locations.calendar.tabRentals')}</ThemedText>
            </Pressable>
          ))}
        </View>

        {tab === 'rentals' ? (
        <View className="gap-2 px-6 pb-3">
          <ScrollView horizontal className="grow-0 shrink-0" showsHorizontalScrollIndicator={false} contentContainerClassName="gap-2">
            {RENTAL_STATUS_FILTERS.filter((s) => s !== 'reservee').map((status) => (
              <Pressable
                key={status}
                onPress={() => setStatusFilter(status)}
                className={`rounded-full border px-4 py-2 ${
                  statusFilter === status ? 'border-graphite bg-graphite' : 'border-border bg-card'
                }`}
              >
                <ThemedText type="small" style={{ color: statusFilter === status ? Brand.white : Palette.textPrimary }}>
                  {t(`locations.status.${status}`)}
                </ThemedText>
              </Pressable>
            ))}
          </ScrollView>
          <ScrollView horizontal className="grow-0 shrink-0" showsHorizontalScrollIndicator={false} contentContainerClassName="gap-2">
            <Pressable
              onPress={() => setVehicleFilter('tous')}
              className={`rounded-full border px-4 py-2 ${
                vehicleFilter === 'tous' ? 'border-graphite bg-graphite' : 'border-border bg-card'
              }`}
            >
              <ThemedText type="small" style={{ color: vehicleFilter === 'tous' ? Brand.white : Palette.textPrimary }}>
                {t('locations.calendar.allVehicles')}
              </ThemedText>
            </Pressable>
            {(vehiclesQuery.data ?? []).map((v) => (
              <Pressable
                key={v.id}
                onPress={() => setVehicleFilter(v.id)}
                className={`rounded-full border px-4 py-2 ${
                  vehicleFilter === v.id ? 'border-graphite bg-graphite' : 'border-border bg-card'
                }`}
              >
                <ThemedText type="small" style={{ color: vehicleFilter === v.id ? Brand.white : Palette.textPrimary }}>
                  {isolatePlate(v.immatriculation)}
                </ThemedText>
              </Pressable>
            ))}
          </ScrollView>
        </View>
        ) : null}

        {isLoading ? (
          <View className="flex-1 items-center justify-center">
            <ActivityIndicator color={Palette.primary} />
          </View>
        ) : (
          <View className="flex-1">
            <Card padded={false} className="mx-6 overflow-hidden pb-2">
              <Calendar
                key={language}
                firstDay={1}
                markingType="multi-dot"
                markedDates={markedDates}
                onDayPress={(day: DateData) => setPeriod((prev) => nextPeriod(prev, day.dateString))}
                enableSwipeMonths
                theme={CALENDAR_THEME}
              />
              <View className="flex-row flex-wrap gap-x-4 gap-y-2 px-4 pt-3">
                {legendStatuses.map((status) => (
                  <View key={status} className="flex-row items-center gap-1.5">
                    <View className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: RENTAL_STATUS_STYLES[status].dot }} />
                    <ThemedText type="small" style={{ color: Palette.textSecondary, fontSize: 12 }}>
                      {t(`locations.status.${status}`)}
                    </ThemedText>
                  </View>
                ))}
              </View>
            </Card>

            <View className="min-h-11 flex-row items-center justify-between gap-3 px-6">
              <ThemedText type="smallBold" className="flex-1">
                {fromDay === toDay
                  ? t('locations.calendar.periodOne', { day: formatDay(`${fromDay}T12:00:00`) })
                  : t('locations.calendar.period', { from: formatDay(`${fromDay}T12:00:00`), to: formatDay(`${toDay}T12:00:00`) })}
              </ThemedText>
              {period ? (
                <Pressable onPress={() => setPeriod(null)} hitSlop={8} accessibilityRole="button">
                  <ThemedText type="smallBold" themeColor="primary">{t('locations.calendar.resetPeriod')}</ThemedText>
                </Pressable>
              ) : (
                <ThemedText type="small" themeColor="textSecondary" className="flex-1 text-right">{t('locations.calendar.pickHint')}</ThemedText>
              )}
            </View>

            {tab === 'free' ? (
              <ScrollView contentContainerClassName="gap-3 px-6 pb-10 pt-2">
                {availability.available.length + availability.unavailable.length === 0 ? (
                  <ThemedText type="default" themeColor="textSecondary" className="pt-10 text-center">{t('locations.calendar.noFleet')}</ThemedText>
                ) : (
                  <ThemedText type="smallBold">{t('locations.calendar.freeSummary', { free: availability.available.length, total: availability.available.length + availability.unavailable.length })}</ThemedText>
                )}
                {availability.available.length === 0 && availability.unavailable.length > 0 ? (
                  <ThemedText type="small" themeColor="textSecondary">{t('locations.calendar.noFree')}</ThemedText>
                ) : null}
                {availability.available.map((vehicle) => {
                  const next = nextBookingStart(vehicle.id, allRentals, range.end);
                  return (
                    <View key={vehicle.id} className="flex-row items-center gap-3 rounded-2xl border border-border bg-card p-4" style={Shadows.card}>
                      <View className="h-3 w-3 rounded-full" style={{ backgroundColor: Palette.success }} />
                      <View className="flex-1 gap-0.5">
                        <ThemedText type="smallBold">{displayName(vehicle)}</ThemedText>
                        <ThemedText type="small" themeColor="textSecondary">{isolatePlate(vehicle.immatriculation)}</ThemedText>
                        <ThemedText type="small" style={{ color: Palette.success }}>
                          {next ? t('locations.calendar.freeUntil', { date: formatDay(next) }) : t('locations.calendar.freeNoLimit')}
                        </ThemedText>
                      </View>
                      <Pressable
                        onPress={() => router.push({ pathname: '/locations/nouveau', params: { vehicleId: vehicle.id, date: fromDay, endDate: toDay } })}
                        accessibilityRole="button"
                        className="min-h-11 justify-center rounded-full bg-graphite px-5"
                      >
                        <ThemedText type="smallBold" style={{ color: Brand.white }}>{t('locations.calendar.rent')}</ThemedText>
                      </Pressable>
                    </View>
                  );
                })}
                {availability.unavailable.length > 0 ? (
                  <ThemedText type="smallBold" themeColor="textSecondary" className="pt-3">{t('locations.calendar.busyTitle')}</ThemedText>
                ) : null}
                {availability.unavailable.map(({ vehicle, reason }) => (
                  <View key={vehicle.id} className="flex-row items-center gap-3 rounded-2xl border border-border bg-card p-4" style={{ opacity: 0.85 }}>
                    <View className="h-3 w-3 rounded-full" style={{ backgroundColor: reason.kind === 'late' ? Brand.orange : Palette.textSecondary }} />
                    <View className="flex-1 gap-0.5">
                      <ThemedText type="smallBold">{displayName(vehicle)}</ThemedText>
                      <ThemedText type="small" themeColor="textSecondary">{isolatePlate(vehicle.immatriculation)}</ThemedText>
                      <ThemedText type="small" themeColor="textSecondary">
                        {reason.kind === 'booked' ? t('locations.wizard.reasons.booked', { date: formatDay(reason.freeFrom) })
                          : reason.kind === 'late' ? t('locations.calendar.lateReason', { date: formatDay(reason.expectedSince) })
                          : t(`locations.wizard.reasons.${reason.kind}`)}
                      </ThemedText>
                    </View>
                  </View>
                ))}
              </ScrollView>
            ) : (
            <FlatList
              data={visibleRentals}
              keyExtractor={(item) => item.id}
              contentContainerClassName="gap-3 px-6 pb-10 pt-4"
              renderItem={({ item }) => {
                const vehicle = vehiclesById.get(item.vehicleId);
                const customer = customersById.get(item.customerId);
                const label = `${vehicle ? displayName(vehicle) : t('locations.unknownVehicle')} · ${
                  customer?.nomComplet ?? t('locations.unknownCustomer')
                }`;
                return (
                  <Pressable
                    onPress={() => router.push(`/locations/${item.id}`)}
                    className="flex-row overflow-hidden rounded-2xl border border-border bg-card"
                    style={Shadows.card}
                  >
                    <View style={{ width: 5, backgroundColor: RENTAL_STATUS_STYLES[item.statut].dot }} />
                    <View className="flex-1 gap-2 p-4">
                      <View className="flex-row items-start justify-between gap-2">
                        <ThemedText type="smallBold" className="flex-1">
                          {label}
                        </ThemedText>
                        <RentalStatusBadge status={item.statut} />
                      </View>
                      <ThemedText type="small" themeColor="textSecondary">
                        {item.numero} · {formatDay(item.dateDebutPrevue)} → {formatDay(item.dateFinPrevue)}
                      </ThemedText>
                      {overlapping.has(item.id) ? <OverlapBadge /> : null}
                    </View>
                  </Pressable>
                );
              }}
              ListEmptyComponent={
                <View className="items-center pt-12">
                  <ThemedText type="default" themeColor="textSecondary">
                    {t('locations.calendar.empty')}
                  </ThemedText>
                </View>
              }
            />
            )}
          </View>
        )}
      </SafeAreaView>
    </ThemedView>
  );
}
