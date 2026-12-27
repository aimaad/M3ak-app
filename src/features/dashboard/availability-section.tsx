import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { Pressable, View } from 'react-native';

import { Brand, Palette } from '@/constants/theme';
import { DateField } from '@/features/customers/form/form-ui';
import type { Rental } from '@/features/rentals/types';
import { addDays, localDay } from '@/features/rentals/booking/day-availability';
import { displayName } from '@/features/vehicles/detail/names';
import { isolatePlate } from '@/features/vehicles/plate-bidi';
import type { Vehicle } from '@/features/vehicles/types';
import { useLanguage } from '@/i18n/use-language';

import { ArrowLink, HText, MicroLabel } from './home-ui';
import { defaultPeriod, periodAvailability, periodDays, periodProblem, type BusyVehicle, type Period } from './period-availability';

const VISIBLE_FREE = 4;
const INK = '#212528';
const ORANGE = '#CA531D';

/**
 * « Disponibilités » : l'employé choisit une période (du … au …, remplie par défaut avec aujourd'hui + 2 jours) et voit les voitures
 * libres SUR TOUTE cette période (jamais « libre aujourd'hui seulement »). « Réserver cette voiture » ouvre la réservation avec la
 * voiture et les dates déjà choisies : elle passe directement au client.
 */
export function AvailabilitySection({ vehicles, rentals, error, onRetry }: { vehicles: Vehicle[]; rentals: Rental[]; error: boolean; onRetry: () => void }) {
  const { t, language } = useLanguage();
  const locale = language === 'ar' ? 'ar-MA' : 'fr-FR';
  const [period, setPeriod] = useState<Period>(() => defaultPeriod());
  const [showAll, setShowAll] = useState(false);
  const [showBusy, setShowBusy] = useState(false);

  const problem = periodProblem(period);
  const result = useMemo(() => (problem === null ? periodAvailability(vehicles, rentals, period) : null), [problem, vehicles, rentals, period]);

  const day = (iso: string) => new Date(`${iso}T12:00:00`).toLocaleDateString(locale, { day: 'numeric', month: 'short' });
  const setFrom = (from: string) => setPeriod((p) => ({ from, to: /^\d{4}-\d{2}-\d{2}$/.test(from) && p.to < from ? from : p.to }));
  const quick = (key: 'today' | 'weekend' | 'week') => {
    const today = localDay(new Date());
    if (key === 'today') setPeriod({ from: today, to: today });
    else if (key === 'week') setPeriod({ from: today, to: addDays(today, 6) });
    else {
      const weekday = new Date().getDay(); // 0 = dimanche … 6 = samedi
      const toSaturday = weekday === 6 ? 0 : weekday === 0 ? -1 : 6 - weekday;
      const saturday = addDays(today, toSaturday);
      setPeriod({ from: saturday < today ? today : saturday, to: addDays(saturday, 1) < today ? today : addDays(saturday, 1) });
    }
    setShowAll(false);
  };

  const free = result?.free ?? [];
  const shownFree = showAll ? free : free.slice(0, VISIBLE_FREE);
  const reason = (b: BusyVehicle<Vehicle>): string => {
    switch (b.reason.kind) {
      case 'booked':
        return t('accueil.home.avail.period.bookedUntil', { day: day(localDay(b.reason.freeFrom)) });
      case 'late':
        return t('accueil.home.avail.sub.late');
      case 'maintenance':
        return t('accueil.home.avail.sub.garage');
      default:
        return t('accueil.home.avail.sub.unavailable');
    }
  };
  const reserve = (vehicleId: string) => router.push({ pathname: '/locations/nouveau', params: { vehicleId, date: period.from, endDate: period.to } });

  return (
    <View style={{ gap: 14 }}>
      <View style={{ paddingHorizontal: 20, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <MicroLabel size={11} track={0.16}>{t('accueil.home.avail.title')}</MicroLabel>
        <ArrowLink label={t('accueil.home.avail.planning')} onPress={() => router.push('/locations/calendrier')} />
      </View>

      {error ? (
        <View style={{ marginHorizontal: 20, alignItems: 'flex-start', gap: 10, borderWidth: 1, borderColor: Palette.border, borderRadius: 18, padding: 16, backgroundColor: Palette.surface }}>
          <HText size={13} color={Palette.textSecondary}>{t('accueil.home.avail.error')}</HText>
          <Pressable onPress={onRetry} accessibilityRole="button" style={{ minHeight: 44, justifyContent: 'center' }}>
            <HText weight="semibold" size={13}>{t('accueil.home.avail.retry')}</HText>
          </Pressable>
        </View>
      ) : (
        <>
          {/* Période : modifiable, remplie par défaut */}
          <View style={{ marginHorizontal: 20, borderRadius: 24, backgroundColor: Brand.white, borderWidth: 1, borderColor: Palette.border, padding: 14, gap: 12 }}>
            <View style={{ flexDirection: 'row', gap: 10 }}>
              <DateField flex label={t('accueil.home.avail.from')} placeholder={t('accueil.home.avail.placeholder')} value={period.from} onChange={setFrom} />
              <DateField flex label={t('accueil.home.avail.to')} placeholder={t('accueil.home.avail.placeholder')} value={period.to} onChange={(to) => setPeriod((p) => ({ ...p, to }))} />
            </View>
            <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
              {(['today', 'weekend', 'week'] as const).map((key) => (
                <Pressable key={key} onPress={() => quick(key)} accessibilityRole="button" style={{ minHeight: 40, borderRadius: 20, paddingHorizontal: 14, justifyContent: 'center', backgroundColor: '#F0F0EE' }}>
                  <HText weight="bold" size={12} color={Brand.graphite}>{t(`accueil.home.avail.quick.${key}`)}</HText>
                </Pressable>
              ))}
            </View>
            {problem ? <HText size={12} color="#A8431A">{t(`accueil.home.avail.problem.${problem}`)}</HText> : null}
          </View>

          {result ? (
            <>
              <View style={{ paddingHorizontal: 22, flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', gap: 10 }}>
                <HText font="display" weight="bold" size={20} color={Brand.graphite}>{free.length === 0 ? t('accueil.home.avail.period.freeNone') : t('accueil.home.avail.period.freeCars', { count: free.length })}</HText>
                <HText size={12} color={Palette.textSecondary}>{`${day(period.from)} → ${day(period.to)} · ${t('accueil.home.avail.period.days', { count: periodDays(period) })}`}</HText>
              </View>

              {free.length === 0 ? (
                <View style={{ marginHorizontal: 20, borderRadius: 20, borderWidth: 1.5, borderStyle: 'dashed', borderColor: '#C9C9C6', padding: 18, alignItems: 'center', gap: 6 }}>
                  <Ionicons name="calendar-outline" size={24} color={Palette.textSecondary} />
                  <HText size={13} color={Palette.textSecondary} style={{ textAlign: 'center' }}>{t('accueil.home.avail.period.none')}</HText>
                </View>
              ) : (
                <View style={{ marginHorizontal: 20, borderRadius: 24, backgroundColor: Brand.white, borderWidth: 1, borderColor: Palette.border, overflow: 'hidden' }}>
                  {shownFree.map(({ vehicle, nextBooking }, i) => (
                    <View key={vehicle.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, borderBottomWidth: i === shownFree.length - 1 ? 0 : 1, borderBottomColor: '#EEEEEC' }}>
                      <View style={{ width: 42, height: 42, borderRadius: 14, backgroundColor: '#F0F0EE', alignItems: 'center', justifyContent: 'center' }}>
                        <Ionicons name="car-outline" size={20} color={Brand.graphite} />
                      </View>
                      <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                        <HText weight="bold" size={14} color={Brand.graphite} numberOfLines={1}>{displayName(vehicle)}</HText>
                        <HText size={12} color={Palette.textSecondary} numberOfLines={1}>{isolatePlate(vehicle.immatriculation)}</HText>
                        <HText weight="semibold" size={11} color={Palette.textSecondary} numberOfLines={1}>
                          {nextBooking ? t('accueil.home.avail.freeUntil', { day: day(localDay(addDays(localDay(nextBooking), -1))) }) : t('accueil.home.avail.freeOpen')}
                        </HText>
                      </View>
                      <Pressable onPress={() => reserve(vehicle.id)} accessibilityRole="button" accessibilityLabel={`${displayName(vehicle)}. ${t('accueil.home.avail.reserve')}`} style={{ minHeight: 44, borderRadius: 22, paddingHorizontal: 14, justifyContent: 'center', backgroundColor: ORANGE }}>
                        <HText weight="bold" size={13} color={Brand.white}>{t('accueil.home.avail.reserve')}</HText>
                      </Pressable>
                    </View>
                  ))}
                </View>
              )}
              {free.length > VISIBLE_FREE ? (
                <Pressable onPress={() => setShowAll((v) => !v)} accessibilityRole="button" style={{ alignSelf: 'center', minHeight: 40, justifyContent: 'center' }}>
                  <HText weight="bold" size={13} color={Brand.graphite}>{showAll ? t('accueil.home.avail.period.less') : t('accueil.home.avail.period.more', { count: free.length - VISIBLE_FREE })}</HText>
                </Pressable>
              ) : null}

              {result.busy.length > 0 ? (
                <View style={{ gap: 10 }}>
                  <Pressable onPress={() => setShowBusy((v) => !v)} accessibilityRole="button" style={{ marginHorizontal: 20, minHeight: 48, borderRadius: 24, backgroundColor: '#F0F0EE', flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 }}>
                    <HText weight="bold" size={13} color={Brand.graphite}>{showBusy ? t('accueil.home.avail.period.hideBusy') : t('accueil.home.avail.period.showBusy', { count: result.busy.length })}</HText>
                    <Ionicons name={showBusy ? 'chevron-up' : 'chevron-down'} size={16} color={Brand.graphite} />
                  </Pressable>
                  {showBusy ? (
                    <View style={{ marginHorizontal: 20, borderRadius: 24, backgroundColor: Brand.white, borderWidth: 1, borderColor: Palette.border, overflow: 'hidden' }}>
                      {result.busy.map((b, i) => (
                        <View key={b.vehicle.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, borderBottomWidth: i === result.busy.length - 1 ? 0 : 1, borderBottomColor: '#EEEEEC' }}>
                          <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                            <HText weight="bold" size={14} color={Brand.graphite} numberOfLines={1}>{displayName(b.vehicle)}</HText>
                            <HText size={12} color={Palette.textSecondary} numberOfLines={2}>{reason(b)}</HText>
                          </View>
                          <View style={{ borderRadius: 8, paddingHorizontal: 8, paddingVertical: 4, backgroundColor: INK }}>
                            <HText weight="bold" size={11} color={Brand.white}>{t('accueil.home.avail.period.busy')}</HText>
                          </View>
                        </View>
                      ))}
                    </View>
                  ) : null}
                </View>
              ) : null}
            </>
          ) : null}
        </>
      )}
    </View>
  );
}
