import { router, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, View } from 'react-native';
import { Calendar, type DateData } from 'react-native-calendars';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ScreenHeader } from '@/components/screen-header';
import { ThemedView } from '@/components/themed-view';
import { Ionicons } from '@expo/vector-icons';
import { Brand, Palette } from '@/constants/theme';
import { HText, MicroLabel } from '@/features/dashboard/home-ui';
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

const CARD = { borderRadius: 22, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#E7E8E6' } as const;
const GREEN = '#1A7F53';

/** Planning : quelles voitures sont libres (par jour ou par période), et toutes les locations avec leur calendrier. */
export default function CalendrierScreen() {
  const { t, language } = useLanguage();
  // Ouvert depuis la prolongation d'une location en retard : on regarde seulement, on ne peut pas louer d'ici.
  const { consult } = useLocalSearchParams<{ consult?: string }>();
  const canRent = consult !== '1';
  setCalendarLocale(language);
  const locale = language === 'ar' ? 'ar-MA' : 'fr-FR';
  const rentalsQuery = useRentals();
  const vehiclesQuery = useVehicles();
  const customersQuery = useCustomers();

  const [statusFilter, setStatusFilter] = useState<RentalStatusFilter>('tous');
  const [vehicleFilter, setVehicleFilter] = useState<string | 'tous'>('tous');
  // Période choisie (un jour, ou du jour A au jour B). Sans choix : aujourd'hui pour les voitures libres, tout pour les locations.
  const [period, setPeriod] = useState<{ start: string; end: string } | null>(null);
  const [tab, setTab] = useState<'free' | 'rentals'>('free');
  const [monthOpen, setMonthOpen] = useState(false);
  const [today] = useState(() => localDayKey(new Date()));

  const allRentals = useMemo(() => rentalsQuery.data ?? [], [rentalsQuery.data]);
  const fleet = useMemo(() => (vehiclesQuery.data ?? []).filter((v) => !v.archivedAt), [vehiclesQuery.data]);
  const vehiclesById = useMemo(() => new Map((vehiclesQuery.data ?? []).map((v) => [v.id, v] as const)), [vehiclesQuery.data]);
  const customersById = useMemo(() => new Map<string, Customer>((customersQuery.data ?? []).map((c) => [c.id, c] as const)), [customersQuery.data]);

  const fromDay = period?.start ?? today;
  const toDay = period?.end ?? today;
  const range = useMemo(() => periodRange(fromDay, toDay), [fromDay, toDay]);
  const availability = useMemo(() => vehicleAvailability(fleet, allRentals, range), [fleet, allRentals, range]);
  const total = availability.available.length + availability.unavailable.length;

  // Bande des 21 prochains jours : le nombre de voitures libres chaque jour, d'un coup d'œil.
  const strip = useMemo(() => {
    const out: { key: string; weekday: string; day: number; free: number }[] = [];
    const base = new Date(`${today}T12:00:00`);
    for (let i = 0; i < 21; i++) {
      const d = new Date(base.getTime() + i * 86_400_000);
      const key = localDayKey(d);
      out.push({ key, weekday: d.toLocaleDateString(locale, { weekday: 'short' }), day: d.getDate(), free: vehicleAvailability(fleet, allRentals, periodRange(key, key)).available.length });
    }
    return out;
  }, [today, fleet, allRentals, locale]);

  const filteredRentals = useMemo(() => allRentals.filter((r) => (statusFilter === 'tous' || r.statut === statusFilter) && (vehicleFilter === 'tous' || r.vehicleId === vehicleFilter)), [allRentals, statusFilter, vehicleFilter]);
  const overlapping = useMemo(() => overlappingRentalIds(allRentals), [allRentals]);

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
      const statuses = [...new Set(rentals.map((rental) => rental.statut))].slice(0, 3);
      marks[day] = { dots: statuses.map((status) => ({ key: status, color: RENTAL_STATUS_STYLES[status].dot })) };
    }
    for (const day of eachDayInRange(fromDay, toDay)) {
      const edge = day === fromDay || day === toDay;
      marks[day] = { ...(marks[day] ?? {}), selected: true, selectedColor: edge ? Palette.primary : '#F4C2A8' };
    }
    return marks;
  }, [daysWithBookings, fromDay, toDay]);

  const visibleRentals = useMemo(() => {
    const list = period ? filteredRentals.filter((r) => r.dateDebutPrevue.slice(0, 10) <= period.end && r.dateFinPrevue.slice(0, 10) >= period.start) : filteredRentals;
    return [...list].sort((a, b) => a.dateDebutPrevue.localeCompare(b.dateDebutPrevue));
  }, [period, filteredRentals]);

  const legendStatuses = RENTAL_STATUS_FILTERS.filter((status): status is Exclude<RentalStatusFilter, 'tous' | 'reservee'> => status !== 'tous' && status !== 'reservee');
  const isLoading = rentalsQuery.isLoading || vehiclesQuery.isLoading || customersQuery.isLoading;
  const dayLabel = (key: string) => formatDay(`${key}T12:00:00`);
  const periodLabel = fromDay === toDay
    ? (fromDay === today ? t('locations.calendar.today') : dayLabel(fromDay))
    : t('locations.calendar.period', { from: dayLabel(fromDay), to: dayLabel(toDay) });
  const freeRatio = total > 0 ? availability.available.length / total : 0;

  const monthCalendar = (
    <View style={{ ...CARD, overflow: 'hidden', paddingBottom: 8 }}>
      <Calendar
        key={language}
        firstDay={1}
        markingType="multi-dot"
        markedDates={markedDates}
        onDayPress={(day: DateData) => setPeriod((prev) => nextPeriod(prev, day.dateString))}
        enableSwipeMonths
        theme={CALENDAR_THEME}
      />
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12, paddingHorizontal: 16, paddingTop: 8 }}>
        {legendStatuses.map((status) => (
          <View key={status} style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            <View style={{ width: 9, height: 9, borderRadius: 5, backgroundColor: RENTAL_STATUS_STYLES[status].dot }} />
            <HText size={12} color={Palette.textSecondary}>{t(`locations.status.${status}`)}</HText>
          </View>
        ))}
      </View>
    </View>
  );

  return (
    <ThemedView className="flex-1">
      <SafeAreaView className="w-full flex-1" edges={['top', 'left', 'right']}>
        <ScreenHeader
          title={t('locations.calendar.title')}
          showBack
          right={canRent ? (
            <Pressable onPress={() => router.dismissTo('/locations')} hitSlop={8}>
              <HText weight="bold" size={14} color={Palette.primary}>{t('locations.calendar.viewList')}</HText>
            </Pressable>
          ) : undefined}
        />

        {/* Onglets : une seule question à la fois */}
        <View style={{ marginHorizontal: 24, marginBottom: 12, height: 46, borderRadius: 16, backgroundColor: '#E4E6E5', padding: 4, flexDirection: 'row', gap: 4 }} accessibilityRole="tablist">
          {(['free', 'rentals'] as const).map((key) => (
            <Pressable key={key} onPress={() => setTab(key)} accessibilityRole="tab" accessibilityState={{ selected: tab === key }}
              style={{ flex: 1, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: tab === key ? '#FFFFFF' : 'transparent' }}>
              <HText weight={tab === key ? 'bold' : 'medium'} size={14} color={tab === key ? '#202527' : Palette.textSecondary}>{t(key === 'free' ? 'locations.calendar.tabFree' : 'locations.calendar.tabRentals')}</HText>
            </Pressable>
          ))}
        </View>

        {isLoading ? (
          <View className="flex-1 items-center justify-center"><ActivityIndicator color={Palette.primary} /></View>
        ) : (
          <ScrollView contentContainerStyle={{ paddingHorizontal: 24, paddingBottom: 48, gap: 14 }} showsVerticalScrollIndicator={false}>
            {tab === 'free' ? (
              <>
                {!canRent ? (
                  <View style={{ borderRadius: 16, padding: 12, backgroundColor: '#FFF3EB', borderWidth: 1, borderColor: '#EC7A45' }}>
                    <HText weight="semibold" size={13} color="#A8431A">{t('locations.calendar.consultOnly')}</HText>
                  </View>
                ) : null}

                {/* 1. Quel jour ? */}
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingVertical: 2 }}>
                  {strip.map((d) => {
                    const inPeriod = d.key >= fromDay && d.key <= toDay;
                    const edge = d.key === fromDay || d.key === toDay;
                    return (
                      <Pressable key={d.key} onPress={() => setPeriod({ start: d.key, end: d.key })} accessibilityRole="button" accessibilityState={{ selected: inPeriod }}
                        style={{ width: 58, height: 84, borderRadius: 20, alignItems: 'center', justifyContent: 'center', gap: 3, backgroundColor: edge ? '#202527' : inPeriod ? '#F4C2A8' : '#FFFFFF', borderWidth: 1, borderColor: edge ? '#202527' : '#E7E8E6' }}>
                        <HText size={12} color={edge ? '#C9CDCF' : Palette.textSecondary}>{d.weekday}</HText>
                        <HText weight="bold" size={20} font="display" color={edge ? '#FFFFFF' : '#202527'}>{String(d.day)}</HText>
                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                          <View style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: d.free > 0 ? GREEN : '#EC7A45' }} />
                          <HText weight="bold" size={11} color={edge ? '#FFFFFF' : '#4A5153'}>{String(d.free)}</HText>
                        </View>
                      </Pressable>
                    );
                  })}
                </ScrollView>

                <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 40 }}>
                  <Pressable onPress={() => setMonthOpen((v) => !v)} accessibilityRole="button" style={{ flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 40 }}>
                    <Ionicons name="calendar-outline" size={18} color={Palette.primary} />
                    <HText weight="bold" size={13} color={Palette.primary}>{t(monthOpen ? 'locations.calendar.hideMonth' : 'locations.calendar.chooseDates')}</HText>
                  </Pressable>
                  {period ? (
                    <Pressable onPress={() => setPeriod(null)} hitSlop={8} accessibilityRole="button">
                      <HText weight="bold" size={13} color={Palette.textSecondary}>{t('locations.calendar.resetPeriod')}</HText>
                    </Pressable>
                  ) : null}
                </View>
                {monthOpen ? <><HText size={12} color={Palette.textSecondary}>{t('locations.calendar.pickHint')}</HText>{monthCalendar}</> : null}

                {/* 2. Le résultat en un coup d'œil */}
                <View style={{ borderRadius: 24, backgroundColor: '#202527', padding: 18, gap: 10 }}>
                  <MicroLabel color="#C9CDCF">{`${t('locations.calendar.heroLabel')} · ${periodLabel}`}</MicroLabel>
                  <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 8 }}>
                    <HText weight="bold" font="display" size={44} color="#FFFFFF">{String(availability.available.length)}</HText>
                    <HText size={15} color="#C9CDCF">{t('locations.calendar.heroOf', { total })}</HText>
                  </View>
                  <View style={{ height: 8, borderRadius: 4, backgroundColor: 'rgba(255,255,255,0.18)', overflow: 'hidden' }}>
                    <View style={{ width: `${Math.round(freeRatio * 100)}%`, height: 8, backgroundColor: '#7BC47F' }} />
                  </View>
                </View>

                {total === 0 ? (
                  <HText size={14} color={Palette.textSecondary} style={{ textAlign: 'center', paddingTop: 12 }}>{t('locations.calendar.noFleet')}</HText>
                ) : null}
                {total > 0 && availability.available.length === 0 ? <HText size={13} color={Palette.textSecondary}>{t('locations.calendar.noFree')}</HText> : null}

                {/* 3. Les voitures libres, avec le bouton pour louer */}
                {availability.available.map((vehicle) => {
                  const next = nextBookingStart(vehicle.id, allRentals, range.end);
                  return (
                    <View key={vehicle.id} style={{ ...CARD, padding: 14, flexDirection: 'row', alignItems: 'center', gap: 12 }}>
                      <View style={{ width: 6, alignSelf: 'stretch', borderRadius: 3, backgroundColor: GREEN }} />
                      <View style={{ flex: 1, gap: 2 }}>
                        <HText weight="bold" size={15}>{displayName(vehicle)}</HText>
                        <HText size={13} color={Palette.textSecondary}>{isolatePlate(vehicle.immatriculation)}</HText>
                        <HText weight="semibold" size={12} color={GREEN}>{next ? t('locations.calendar.freeUntil', { date: formatDay(next) }) : t('locations.calendar.freeNoLimit')}</HText>
                      </View>
                      {canRent ? (
                      <Pressable onPress={() => router.push({ pathname: '/locations/nouveau', params: { vehicleId: vehicle.id, date: fromDay, endDate: toDay } })} accessibilityRole="button"
                        style={{ minHeight: 44, borderRadius: 16, paddingHorizontal: 18, alignItems: 'center', justifyContent: 'center', backgroundColor: Brand.orange }}>
                        <HText weight="bold" size={14} color="#FFFFFF">{t('locations.calendar.rent')}</HText>
                      </Pressable>
                      ) : null}
                    </View>
                  );
                })}

                {/* 4. Les autres, avec la raison */}
                {availability.unavailable.length > 0 ? <MicroLabel>{t('locations.calendar.busyTitle')}</MicroLabel> : null}
                {availability.unavailable.map(({ vehicle, reason }) => (
                  <View key={vehicle.id} style={{ ...CARD, padding: 14, flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: '#FAFAF9' }}>
                    <View style={{ width: 6, alignSelf: 'stretch', borderRadius: 3, backgroundColor: reason.kind === 'late' ? '#EC7A45' : '#C9CDCF' }} />
                    <View style={{ flex: 1, gap: 2 }}>
                      <HText weight="bold" size={14} color="#4A5153">{displayName(vehicle)}</HText>
                      <HText size={12} color={Palette.textSecondary}>{isolatePlate(vehicle.immatriculation)}</HText>
                      <HText weight="semibold" size={12} color={reason.kind === 'late' ? '#A8431A' : '#4A5153'}>
                        {reason.kind === 'booked' ? t('locations.wizard.reasons.booked', { date: formatDay(reason.freeFrom) })
                          : reason.kind === 'late' ? t('locations.calendar.lateReason', { date: formatDay(reason.expectedSince) })
                          : t(`locations.wizard.reasons.${reason.kind}`)}
                      </HText>
                    </View>
                  </View>
                ))}
              </>
            ) : (
              <>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }} style={{ flexGrow: 0 }}>
                  {RENTAL_STATUS_FILTERS.filter((s) => s !== 'reservee').map((status) => (
                    <Pressable key={status} onPress={() => setStatusFilter(status)} accessibilityRole="button" accessibilityState={{ selected: statusFilter === status }}
                      style={{ minHeight: 40, paddingHorizontal: 16, borderRadius: 20, alignItems: 'center', justifyContent: 'center', backgroundColor: statusFilter === status ? '#202527' : '#FFFFFF', borderWidth: 1, borderColor: statusFilter === status ? '#202527' : '#E7E8E6' }}>
                      <HText weight="semibold" size={13} color={statusFilter === status ? '#FFFFFF' : '#202527'}>{t(`locations.status.${status}`)}</HText>
                    </Pressable>
                  ))}
                </ScrollView>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }} style={{ flexGrow: 0 }}>
                  {(['tous', ...fleet.map((v) => v.id)] as const).map((id) => (
                    <Pressable key={id} onPress={() => setVehicleFilter(id)} accessibilityRole="button" accessibilityState={{ selected: vehicleFilter === id }}
                      style={{ minHeight: 40, paddingHorizontal: 16, borderRadius: 20, alignItems: 'center', justifyContent: 'center', backgroundColor: vehicleFilter === id ? '#202527' : '#FFFFFF', borderWidth: 1, borderColor: vehicleFilter === id ? '#202527' : '#E7E8E6' }}>
                      <HText weight="semibold" size={13} color={vehicleFilter === id ? '#FFFFFF' : '#202527'}>{id === 'tous' ? t('locations.calendar.allVehicles') : isolatePlate(vehiclesById.get(id)?.immatriculation ?? '')}</HText>
                    </Pressable>
                  ))}
                </ScrollView>

                {monthCalendar}
                <HText size={12} color={Palette.textSecondary}>{t('locations.calendar.pickHint')}</HText>
                {period ? (
                  <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
                    <HText weight="bold" size={14}>{periodLabel}</HText>
                    <Pressable onPress={() => setPeriod(null)} hitSlop={8} accessibilityRole="button"><HText weight="bold" size={13} color={Palette.primary}>{t('locations.calendar.resetPeriod')}</HText></Pressable>
                  </View>
                ) : null}

                {visibleRentals.length === 0 ? (
                  <HText size={14} color={Palette.textSecondary} style={{ textAlign: 'center', paddingTop: 24 }}>{t('locations.calendar.empty')}</HText>
                ) : null}
                {visibleRentals.map((item) => {
                  const vehicle = vehiclesById.get(item.vehicleId);
                  const customer = customersById.get(item.customerId);
                  return (
                    <Pressable key={item.id} onPress={() => router.push(`/locations/${item.id}`)} accessibilityRole="button" style={{ ...CARD, flexDirection: 'row', overflow: 'hidden' }}>
                      <View style={{ width: 6, backgroundColor: RENTAL_STATUS_STYLES[item.statut].dot }} />
                      <View style={{ flex: 1, padding: 14, gap: 6 }}>
                        <View style={{ flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: 8 }}>
                          <HText weight="bold" size={14} style={{ flex: 1 }}>{`${vehicle ? displayName(vehicle) : t('locations.unknownVehicle')} · ${customer?.nomComplet ?? t('locations.unknownCustomer')}`}</HText>
                          <RentalStatusBadge status={item.statut} />
                        </View>
                        <HText size={13} color={Palette.textSecondary}>{`${item.numero} · ${formatDay(item.dateDebutPrevue)} → ${formatDay(item.dateFinPrevue)}`}</HText>
                        {overlapping.has(item.id) ? <OverlapBadge /> : null}
                      </View>
                    </Pressable>
                  );
                })}
              </>
            )}
          </ScrollView>
        )}
      </SafeAreaView>
    </ThemedView>
  );
}
