import { router, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Pager } from '@/components/pager';
import { ScreenHeader } from '@/components/screen-header';
import { ThemedView } from '@/components/themed-view';
import { Brand, Palette } from '@/constants/theme';
import { addDays } from '@/features/rentals/booking/day-availability';
import { PeriodPicker } from '@/features/dashboard/period-picker';
import { PlanningRentals } from '@/features/rentals/planning-list';
import { HText, MicroLabel } from '@/features/dashboard/home-ui';
import { defaultPeriod, periodDays, periodProblem } from '@/features/dashboard/period-availability';
import { useCustomers } from '@/features/customers/hooks';
import { useRentals } from '@/features/rentals/hooks';
import { setCalendarLocale } from '@/features/rentals/calendar-locale';
import { vehicleAvailability } from '@/features/rentals/availability';
import { localDayKey, nextBookingStart, periodRange } from '@/features/rentals/planning';
import { displayName } from '@/features/vehicles/detail/names';
import { useVehicles } from '@/features/vehicles/hooks';
import { isolatePlate } from '@/features/vehicles/plate-bidi';
import { useLanguage } from '@/i18n/use-language';
import { usePagination } from '@/lib/pagination';

const PAGE = 8;

function formatDay(iso: string, locale = 'fr-FR'): string {
  return new Date(iso).toLocaleDateString(locale, { day: '2-digit', month: 'short' });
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
  const fmt = (iso: string) => formatDay(iso, locale);
  const rentalsQuery = useRentals();
  const vehiclesQuery = useVehicles();
  const customersQuery = useCustomers();

  // Onglet « Voitures libres » : période du … au … remplie par défaut (aujourd'hui + 2 jours), voitures libres sur TOUTE la période.
  const [freePeriod, setFreePeriod] = useState(() => defaultPeriod());
  const [tab, setTab] = useState<'free' | 'rentals'>('free');
  const [today] = useState(() => localDayKey(new Date()));

  const allRentals = useMemo(() => rentalsQuery.data ?? [], [rentalsQuery.data]);
  const fleet = useMemo(() => (vehiclesQuery.data ?? []).filter((v) => !v.archivedAt), [vehiclesQuery.data]);
  const freeProblem = periodProblem(freePeriod);
  const range = useMemo(() => periodRange(freePeriod.from, freePeriod.to), [freePeriod]);
  const availability = useMemo(() => (freeProblem ? { available: [], unavailable: [] } : vehicleAvailability(fleet, allRentals, range)), [fleet, allRentals, range, freeProblem]);
  const total = freeProblem ? fleet.length : availability.available.length + availability.unavailable.length;

  const isLoading = rentalsQuery.isLoading || vehiclesQuery.isLoading || customersQuery.isLoading;
  const dayLabel = (key: string) => fmt(`${key}T12:00:00`);
  const freeLabel = freePeriod.from === freePeriod.to ? dayLabel(freePeriod.from) : t('locations.calendar.period', { from: dayLabel(freePeriod.from), to: dayLabel(freePeriod.to) });
  const periodKey = `${freePeriod.from}|${freePeriod.to}`;
  const freePager = usePagination(availability.available, periodKey, PAGE);
  const busyPager = usePagination(availability.unavailable, periodKey, PAGE);
  const freeRatio = total > 0 ? availability.available.length / total : 0;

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

                {/* 1. Quelle période ? (modifiable, remplie par défaut) */}
                <View style={{ ...CARD, padding: 14, gap: 12 }}>
                  <PeriodPicker value={freePeriod} onChange={setFreePeriod} />
                  <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
                    {([['today', 0], ['tomorrow', 1], ['week', 6]] as const).map(([key, extra]) => {
                      const from = key === 'tomorrow' ? addDays(today, 1) : today;
                      const to = key === 'tomorrow' ? from : addDays(today, extra);
                      const active = freePeriod.from === from && freePeriod.to === to;
                      return (
                        <Pressable key={key} onPress={() => setFreePeriod({ from, to })} accessibilityRole="button" accessibilityState={{ selected: active }}
                          style={{ minHeight: 40, borderRadius: 20, paddingHorizontal: 14, justifyContent: 'center', backgroundColor: active ? '#202527' : '#F0F0EE' }}>
                          <HText weight="bold" size={12} color={active ? '#FFFFFF' : '#202527'}>{t(`locations.calendar.quick.${key}`)}</HText>
                        </Pressable>
                      );
                    })}
                  </View>
                  {freeProblem ? <HText size={12} color="#A8431A">{t(`accueil.home.avail.problem.${freeProblem}`)}</HText> : <HText size={12} color={Palette.textSecondary}>{t('locations.calendar.freeHint', { count: periodDays(freePeriod) })}</HText>}
                </View>

                {/* 2. Le résultat en un coup d'œil */}
                <View style={{ borderRadius: 24, backgroundColor: '#202527', padding: 18, gap: 10 }}>
                  <MicroLabel color="#C9CDCF">{`${t('locations.calendar.heroLabel')} · ${freeLabel}`}</MicroLabel>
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
                {total > 0 && !freeProblem && availability.available.length === 0 ? <HText size={13} color={Palette.textSecondary}>{t('locations.calendar.noFree')}</HText> : null}

                {/* 3. Les voitures libres, avec le bouton pour louer */}
                {freePager.items.map((vehicle) => {
                  const next = nextBookingStart(vehicle.id, allRentals, range.end);
                  return (
                    <View key={vehicle.id} style={{ ...CARD, padding: 14, flexDirection: 'row', alignItems: 'center', gap: 12 }}>
                      <View style={{ width: 6, alignSelf: 'stretch', borderRadius: 3, backgroundColor: GREEN }} />
                      <View style={{ flex: 1, gap: 2 }}>
                        <HText weight="bold" size={15}>{displayName(vehicle)}</HText>
                        <HText size={13} color={Palette.textSecondary}>{isolatePlate(vehicle.immatriculation)}</HText>
                        <HText weight="semibold" size={12} color={GREEN}>{next ? t('locations.calendar.freeUntil', { date: fmt(next) }) : t('locations.calendar.freeNoLimit')}</HText>
                      </View>
                      {canRent ? (
                      <Pressable onPress={() => router.push({ pathname: '/locations/nouveau', params: { vehicleId: vehicle.id, date: freePeriod.from, endDate: freePeriod.to } })} accessibilityRole="button"
                        style={{ minHeight: 44, borderRadius: 16, paddingHorizontal: 18, alignItems: 'center', justifyContent: 'center', backgroundColor: Brand.orange }}>
                        <HText weight="bold" size={14} color="#FFFFFF">{t('locations.calendar.rent')}</HText>
                      </Pressable>
                      ) : null}
                    </View>
                  );
                })}

                <Pager page={freePager.page} pageCount={freePager.pageCount} onChange={freePager.setPage} />

                {/* 4. Les autres, avec la raison */}
                {availability.unavailable.length > 0 ? <MicroLabel>{`${t('locations.calendar.busyTitle')} · ${availability.unavailable.length}`}</MicroLabel> : null}
                {busyPager.items.map(({ vehicle, reason }) => (
                  <View key={vehicle.id} style={{ ...CARD, padding: 14, flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: '#FAFAF9' }}>
                    <View style={{ width: 6, alignSelf: 'stretch', borderRadius: 3, backgroundColor: reason.kind === 'late' ? '#EC7A45' : '#C9CDCF' }} />
                    <View style={{ flex: 1, gap: 2 }}>
                      <HText weight="bold" size={14} color="#4A5153">{displayName(vehicle)}</HText>
                      <HText size={12} color={Palette.textSecondary}>{isolatePlate(vehicle.immatriculation)}</HText>
                      <HText weight="semibold" size={12} color={reason.kind === 'late' ? '#A8431A' : '#4A5153'}>
                        {reason.kind === 'booked' ? t('locations.wizard.reasons.booked', { date: fmt(reason.freeFrom) })
                          : reason.kind === 'late' ? t('locations.calendar.lateReason', { date: fmt(reason.expectedSince) })
                          : t(`locations.wizard.reasons.${reason.kind}`)}
                      </HText>
                    </View>
                  </View>
                ))}
                <Pager page={busyPager.page} pageCount={busyPager.pageCount} onChange={busyPager.setPage} />
              </>
            ) : (
              <PlanningRentals rentals={allRentals} vehicles={vehiclesQuery.data ?? []} customers={customersQuery.data ?? []} />
            )}
          </ScrollView>
        )}
      </SafeAreaView>
    </ThemedView>
  );
}
