import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { Pressable, View } from 'react-native';
import { Calendar, type DateData } from 'react-native-calendars';

import { DraggableSheet } from '@/components/draggable-sheet';
import { Brand, Palette } from '@/constants/theme';
import { TypeSheet } from '@/features/customers/form/form-ui';
import type { Customer } from '@/features/customers/types';
import { HText, MicroLabel } from '@/features/dashboard/home-ui';
import { MONO } from '@/features/customers/list/list-ui';
import { displayName } from '@/features/vehicles/detail/names';
import { isolatePlate } from '@/features/vehicles/plate-bidi';
import type { Vehicle } from '@/features/vehicles/types';
import { useLanguage } from '@/i18n/use-language';
import { usePagination } from '@/lib/pagination';

import { overlappingRentalIds } from './availability';
import { setCalendarLocale } from './calendar-locale';
import { CALENDAR_THEME } from './calendar-theme';
import { addDays, localDay } from './booking/day-availability';
import { RENTAL_STATUS_FILTERS, type RentalStatusFilter } from './filters';
import { OverlapBadge } from './overlap-badge';
import { filterPlanningRentals, planningCounts, type PlanningPeriod } from './planning-list-logic';
import { nextPeriod } from './planning';
import { RENTAL_STATUS_STYLES, RentalStatusBadge } from './rental-status-badge';
import type { Rental } from './types';

const INK = '#212528';
const ORANGE = '#CA531D';
const PAGE = 8;

function eachDay(start: string, end: string): string[] {
  const days: string[] = [];
  for (let day = start, n = 0; day <= end && n < 400; day = addDays(day, 1), n++) days.push(day);
  return days;
}

/**
 * Planning › Locations : bandeau de chiffres, filtres (statut, véhicule, dates), calendrier du mois au besoin, puis la liste en cartes
 * paginée par 8. Toucher une carte ouvre la location.
 */
export function PlanningRentals({ rentals, vehicles, customers }: { rentals: Rental[]; vehicles: Vehicle[]; customers: Customer[] }) {
  const { t, language } = useLanguage();
  setCalendarLocale(language);
  const locale = language === 'ar' ? 'ar-MA' : 'fr-FR';
  const isRtl = language === 'ar';

  const [status, setStatus] = useState<RentalStatusFilter>('tous');
  const [vehicleId, setVehicleId] = useState<string>('tous');
  const [period, setPeriod] = useState<PlanningPeriod>(null);
  const [calendarOpen, setCalendarOpen] = useState(false);
  const [vehicleSheet, setVehicleSheet] = useState(false);

  const vehiclesById = useMemo(() => new Map(vehicles.map((v) => [v.id, v] as const)), [vehicles]);
  const customersById = useMemo(() => new Map(customers.map((c) => [c.id, c] as const)), [customers]);
  const overlapping = useMemo(() => overlappingRentalIds(rentals), [rentals]);

  const inPeriod = useMemo(() => filterPlanningRentals(rentals, { status: 'tous', vehicleId, period }), [rentals, vehicleId, period]);
  const counts = useMemo(() => planningCounts(inPeriod), [inPeriod]);
  const list = useMemo(() => filterPlanningRentals(rentals, { status, vehicleId, period }), [rentals, status, vehicleId, period]);
  const pager = usePagination(list, `${status}|${vehicleId}|${period?.start ?? ''}|${period?.end ?? ''}`, PAGE);

  const dayText = (key: string) => new Date(`${key}T12:00:00`).toLocaleDateString(locale, { day: 'numeric', month: 'short' });
  const periodText = !period ? t('locations.calendar.list.allDates') : period.start === period.end ? dayText(period.start) : `${dayText(period.start)} → ${dayText(period.end)}`;
  const filtered = status !== 'tous' || vehicleId !== 'tous' || !!period;
  const vehicleLabel = vehicleId === 'tous' ? t('locations.calendar.allVehicles') : vehiclesById.get(vehicleId) ? displayName(vehiclesById.get(vehicleId) as Vehicle) : t('locations.unknownVehicle');

  // Points de couleur par jour (statuts des locations visibles, hors filtre de période) + période choisie.
  const marks = useMemo(() => {
    const out: Record<string, { dots?: { key: string; color: string }[]; selected?: boolean; selectedColor?: string }> = {};
    const statusOf = new Map<string, Set<Rental['statut']>>();
    for (const r of filterPlanningRentals(rentals, { status, vehicleId, period: null })) {
      for (const day of eachDay(localDay(r.dateDebutPrevue), localDay(r.dateFinPrevue))) {
        const set = statusOf.get(day) ?? new Set();
        set.add(r.statut);
        statusOf.set(day, set);
      }
    }
    for (const [day, set] of statusOf) out[day] = { dots: [...set].slice(0, 3).map((s) => ({ key: s, color: RENTAL_STATUS_STYLES[s].dot })) };
    if (period) for (const day of eachDay(period.start, period.end)) out[day] = { ...(out[day] ?? {}), selected: true, selectedColor: day === period.start || day === period.end ? Palette.primary : '#F4C2A8' };
    return out;
  }, [rentals, status, vehicleId, period]);

  const statusPills = RENTAL_STATUS_FILTERS.filter((s) => s !== 'reservee');
  const vehicleOptions = [{ key: 'tous', label: t('locations.calendar.allVehicles') }, ...vehicles.filter((v) => !v.archivedAt).map((v) => ({ key: v.id, label: `${displayName(v)} · ${isolatePlate(v.immatriculation)}` }))];
  const round = { width: 44, height: 44, borderRadius: 22, backgroundColor: '#F0F0EE', alignItems: 'center', justifyContent: 'center' } as const;

  return (
    <View style={{ gap: 14 }}>
      {/* Bandeau : le nombre de locations et trois chiffres */}
      <View style={{ borderRadius: 28, backgroundColor: INK, padding: 20, gap: 16 }}>
        <View style={{ flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between', gap: 10 }}>
          <View style={{ gap: 2, flexShrink: 1 }}>
            <MicroLabel color="#C9CDCF">{t('locations.calendar.list.heroLabel')}</MicroLabel>
            <HText font="display" weight="bold" size={46} color={Brand.white} style={{ lineHeight: 50 }}>{String(list.length)}</HText>
          </View>
          <View style={{ borderRadius: 12, paddingHorizontal: 10, paddingVertical: 5, backgroundColor: 'rgba(255,255,255,0.12)', maxWidth: '55%' }}>
            <HText weight="bold" size={12} color={Brand.white} numberOfLines={1}>{periodText}</HText>
          </View>
        </View>
        <View style={{ flexDirection: 'row', gap: 8 }}>
          {([['ongoing', counts.ongoing], ['upcoming', counts.upcoming], ['done', counts.done]] as const).map(([key, value]) => (
            <View key={key} style={{ flex: 1, borderRadius: 16, padding: 12, gap: 2, backgroundColor: 'rgba(255,255,255,0.08)' }}>
              <HText font="display" weight="bold" size={22} color={key === 'ongoing' ? '#EC7A45' : Brand.white}>{String(value)}</HText>
              <HText size={11} color="rgba(255,255,255,0.7)" numberOfLines={1}>{t(`locations.calendar.list.${key}`)}</HText>
            </View>
          ))}
        </View>
      </View>

      {/* Filtres : une zone grise, clairement des filtres */}
      <View style={{ borderRadius: 24, backgroundColor: '#E9E9E6', padding: 14, gap: 12 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
          <HText weight="bold" size={13} color={Brand.graphite}>{t('locations.calendar.list.filters')}</HText>
          {filtered ? (
            <Pressable onPress={() => { setStatus('tous'); setVehicleId('tous'); setPeriod(null); }} accessibilityRole="button" hitSlop={8}>
              <HText weight="bold" size={12} color={Palette.textSecondary}>{t('locations.calendar.list.reset')}</HText>
            </Pressable>
          ) : null}
        </View>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {statusPills.map((s) => {
            const on = status === s;
            return (
              <Pressable key={s} onPress={() => setStatus(s)} accessibilityRole="button" accessibilityState={{ selected: on }} style={{ minHeight: 40, paddingHorizontal: 14, borderRadius: 20, justifyContent: 'center', backgroundColor: on ? INK : Brand.white }}>
                <HText weight="bold" size={12} color={on ? Brand.white : Brand.graphite}>{s === 'tous' ? t('locations.calendar.list.allStatuses') : t(`locations.status.${s}`)}</HText>
              </Pressable>
            );
          })}
        </View>
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <Pressable onPress={() => setVehicleSheet(true)} accessibilityRole="button" accessibilityLabel={t('locations.calendar.filterByVehicle')} style={{ flex: 1, minHeight: 48, borderRadius: 16, paddingHorizontal: 14, flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: Brand.white, borderWidth: vehicleId !== 'tous' ? 1.5 : 0, borderColor: ORANGE }}>
            <Ionicons name="car-outline" size={17} color={Brand.graphite} />
            <HText weight="bold" size={13} color={Brand.graphite} numberOfLines={1} style={{ flex: 1 }}>{vehicleLabel}</HText>
            <Ionicons name="chevron-down" size={15} color={Palette.textSecondary} />
          </Pressable>
          <Pressable onPress={() => setCalendarOpen(true)} accessibilityRole="button" accessibilityLabel={periodText} style={{ flex: 1, minHeight: 48, borderRadius: 16, paddingHorizontal: 14, flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: Brand.white, borderWidth: period ? 1.5 : 0, borderColor: ORANGE }}>
            <Ionicons name="calendar-outline" size={17} color={Brand.graphite} />
            <HText weight="bold" size={13} color={Brand.graphite} numberOfLines={1} style={{ flex: 1 }}>{periodText}</HText>
            <Ionicons name="chevron-down" size={15} color={Palette.textSecondary} />
          </Pressable>
        </View>
      </View>

      {/* La liste, en cartes */}
      {list.length === 0 ? (
        <View style={{ borderRadius: 22, borderWidth: 1.5, borderStyle: 'dashed', borderColor: '#C9C9C6', padding: 22, alignItems: 'center', gap: 8 }}>
          <Ionicons name="calendar-outline" size={26} color={Palette.textSecondary} />
          <HText size={14} color={Palette.textSecondary} style={{ textAlign: 'center' }}>{t('locations.calendar.empty')}</HText>
        </View>
      ) : (
        <View style={{ gap: 10 }}>
          {pager.items.map((item) => {
            const vehicle = vehiclesById.get(item.vehicleId);
            const customer = customersById.get(item.customerId);
            const start = new Date(item.dateDebutPrevue);
            return (
              <Pressable key={item.id} onPress={() => router.push({ pathname: '/locations/[id]', params: { id: item.id } })} accessibilityRole="button" style={{ borderRadius: 22, backgroundColor: Brand.white, borderWidth: 1, borderColor: Palette.border, padding: 12, gap: 8 }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
                  <View style={{ width: 56, height: 62, borderRadius: 16, backgroundColor: INK, alignItems: 'center', justifyContent: 'center' }}>
                    <HText font="display" weight="bold" size={22} color={Brand.white} style={{ lineHeight: 26 }}>{String(start.getDate())}</HText>
                    <HText weight="bold" size={11} color="#EC7A45" numberOfLines={1}>{start.toLocaleDateString(locale, { month: 'short' })}</HText>
                  </View>
                  <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                    <HText weight="bold" size={15} color={Brand.graphite} numberOfLines={1}>{vehicle ? displayName(vehicle) : t('locations.unknownVehicle')}</HText>
                    {vehicle ? (
                      <View style={{ alignSelf: 'flex-start', borderRadius: 8, paddingHorizontal: 8, paddingVertical: 2, backgroundColor: '#F0F0EE' }}>
                        <HText weight="bold" size={12} color={Brand.graphite} numberOfLines={1} style={{ fontFamily: MONO }}>{isolatePlate(vehicle.immatriculation)}</HText>
                      </View>
                    ) : null}
                    <HText size={13} color={Palette.textSecondary} numberOfLines={1}>{customer?.nomComplet ?? t('locations.unknownCustomer')}</HText>
                    <HText size={11} color={Palette.textSecondary} numberOfLines={1} style={{ fontFamily: MONO }}>{`${item.numero} · ${dayText(localDay(item.dateDebutPrevue))} → ${dayText(localDay(item.dateFinPrevue))}`}</HText>
                  </View>
                  <Ionicons name={isRtl ? 'chevron-back' : 'chevron-forward'} size={18} color={Palette.textMuted} />
                </View>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                  <RentalStatusBadge status={item.statut} />
                  {overlapping.has(item.id) ? <OverlapBadge /> : null}
                </View>
              </Pressable>
            );
          })}
        </View>
      )}

      {pager.pageCount > 1 ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 4 }}>
          <Pressable accessibilityRole="button" accessibilityLabel={t('locations.calendar.list.prev')} disabled={pager.page <= 1} onPress={() => pager.setPage(pager.page - 1)} style={[round, pager.page <= 1 ? { opacity: 0.4 } : null]}>
            <Ionicons name={isRtl ? 'chevron-forward' : 'chevron-back'} size={18} color={Brand.graphite} />
          </Pressable>
          <HText weight="bold" size={14} color={Brand.graphite}>{t('locations.calendar.list.pageOf', { page: pager.page, count: pager.pageCount })}</HText>
          <Pressable accessibilityRole="button" accessibilityLabel={t('locations.calendar.list.next')} disabled={pager.page >= pager.pageCount} onPress={() => pager.setPage(pager.page + 1)} style={[round, pager.page >= pager.pageCount ? { opacity: 0.4 } : null]}>
            <Ionicons name={isRtl ? 'chevron-back' : 'chevron-forward'} size={18} color={Brand.graphite} />
          </Pressable>
        </View>
      ) : null}

      <DraggableSheet visible={calendarOpen} title={t('locations.calendar.list.datesTitle')} onClose={() => setCalendarOpen(false)}>
        <Calendar
          key={language}
          firstDay={1}
          markingType="multi-dot"
          markedDates={marks}
          onDayPress={(day: DateData) => setPeriod((prev) => nextPeriod(prev, day.dateString))}
          enableSwipeMonths
          theme={CALENDAR_THEME}
        />
        <HText size={12} color={Palette.textSecondary} style={{ paddingHorizontal: 8 }}>{t('locations.calendar.pickHint')}</HText>
        <View style={{ flexDirection: 'row', gap: 10 }}>
          {period ? (
            <Pressable onPress={() => setPeriod(null)} accessibilityRole="button" style={{ flex: 1, minHeight: 52, borderRadius: 26, alignItems: 'center', justifyContent: 'center', backgroundColor: '#F0F0EE' }}>
              <HText weight="bold" size={14} color={Brand.graphite}>{t('locations.calendar.list.allDates')}</HText>
            </Pressable>
          ) : null}
          <Pressable onPress={() => setCalendarOpen(false)} accessibilityRole="button" style={{ flex: 1, minHeight: 52, borderRadius: 26, alignItems: 'center', justifyContent: 'center', backgroundColor: INK }}>
            <HText weight="bold" size={14} color={Brand.white}>{t('locations.calendar.list.apply')}</HText>
          </Pressable>
        </View>
      </DraggableSheet>

      <TypeSheet visible={vehicleSheet} title={t('locations.calendar.filterByVehicle')} options={vehicleOptions} onClose={() => setVehicleSheet(false)} onPick={(key) => { setVehicleId(key); setVehicleSheet(false); }} />
    </View>
  );
}
