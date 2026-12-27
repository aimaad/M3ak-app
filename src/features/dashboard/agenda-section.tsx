import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { Pressable, View } from 'react-native';

import { Brand, Palette } from '@/constants/theme';
import type { Customer } from '@/features/customers/types';
import { addDays, localDay } from '@/features/rentals/booking/day-availability';
import type { Rental } from '@/features/rentals/types';
import { displayName } from '@/features/vehicles/detail/names';
import type { Vehicle } from '@/features/vehicles/types';
import { useLanguage } from '@/i18n/use-language';

import { agendaEvents, agendaWeek, weekStart } from './agenda';
import { ArrowLink, HText, MicroLabel } from './home-ui';
import type { RentalFocus } from './kpis';

const INK = '#212528';
const ORANGE = '#CA531D';

/**
 * « Agenda » : une vraie semaine (lundi → dimanche) avec, pour chaque jour, des points départs / retours ; on touche un jour pour voir
 * sa journée heure par heure. Dessous : les réservations à confirmer et les locations à venir.
 */
export function AgendaSection({
  rentals,
  customers,
  vehicles,
  pendingConfirmation,
  upcoming7Days,
  onOpenFocus,
}: {
  rentals: Rental[];
  customers: Customer[];
  vehicles: Vehicle[];
  pendingConfirmation: number;
  upcoming7Days: number;
  onOpenFocus: (focus: RentalFocus) => void;
}) {
  const { t, language } = useLanguage();
  const locale = language === 'ar' ? 'ar-MA' : 'fr-FR';
  const today = localDay(new Date());
  const [start, setStart] = useState(() => weekStart(today));
  const [selected, setSelected] = useState(today);

  const week = useMemo(() => agendaWeek(rentals, start), [rentals, start]);
  const events = useMemo(() => agendaEvents(rentals, selected), [rentals, selected]);
  const vehicleById = useMemo(() => new Map(vehicles.map((v) => [v.id, v] as const)), [vehicles]);
  const customerById = useMemo(() => new Map(customers.map((c) => [c.id, c] as const)), [customers]);

  const at = (key: string) => new Date(`${key}T12:00:00`);
  const monthTitle = at(start).toLocaleDateString(locale, { month: 'long', year: 'numeric' });
  const selectedTitle = at(selected).toLocaleDateString(locale, { weekday: 'long', day: 'numeric', month: 'long' });
  const goWeek = (delta: number) => {
    const next = addDays(start, delta * 7);
    setStart(next);
    setSelected(next <= today && today < addDays(next, 7) ? today : next);
  };
  const onCurrentWeek = start === weekStart(today);
  const back = language === 'ar' ? 'chevron-forward' : 'chevron-back';
  const forward = language === 'ar' ? 'chevron-back' : 'chevron-forward';

  return (
    <View style={{ gap: 14, paddingHorizontal: 20 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <MicroLabel size={11} track={0.16}>{t('accueil.home.agenda.title')}</MicroLabel>
        <ArrowLink label={t('accueil.home.agenda.planning')} onPress={() => router.push('/locations/calendrier')} />
      </View>

      <View style={{ borderRadius: 24, backgroundColor: Brand.white, borderWidth: 1, borderColor: Palette.border, overflow: 'hidden' }}>
        {/* Mois + navigation de semaine */}
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16, paddingTop: 14 }}>
          <HText font="display" weight="bold" size={17} color={Brand.graphite} style={{ textTransform: 'capitalize' }}>{monthTitle}</HText>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            {!onCurrentWeek ? (
              <Pressable onPress={() => { setStart(weekStart(today)); setSelected(today); }} accessibilityRole="button" style={{ minHeight: 36, borderRadius: 18, paddingHorizontal: 12, justifyContent: 'center', backgroundColor: '#F0F0EE' }}>
                <HText weight="bold" size={12} color={Brand.graphite}>{t('accueil.home.agenda.today')}</HText>
              </Pressable>
            ) : null}
            <Pressable onPress={() => goWeek(-1)} accessibilityRole="button" accessibilityLabel={t('accueil.home.agenda.prevWeek')} style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: '#F0F0EE', alignItems: 'center', justifyContent: 'center' }}>
              <Ionicons name={back} size={18} color={Brand.graphite} />
            </Pressable>
            <Pressable onPress={() => goWeek(1)} accessibilityRole="button" accessibilityLabel={t('accueil.home.agenda.nextWeek')} style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: '#F0F0EE', alignItems: 'center', justifyContent: 'center' }}>
              <Ionicons name={forward} size={18} color={Brand.graphite} />
            </Pressable>
          </View>
        </View>

        {/* La semaine */}
        <View style={{ flexDirection: 'row', paddingHorizontal: 10, paddingTop: 12, paddingBottom: 14, gap: 4 }}>
          {week.map((d) => {
            const isSelected = d.key === selected;
            const isToday = d.key === today;
            const date = at(d.key);
            return (
              <Pressable key={d.key} onPress={() => setSelected(d.key)} accessibilityRole="button" accessibilityState={{ selected: isSelected }}
                accessibilityLabel={`${date.toLocaleDateString(locale, { weekday: 'long', day: 'numeric', month: 'long' })}. ${t('accueil.home.agenda.dayCount', { dep: d.departures, ret: d.returns })}`}
                style={{ flex: 1, minHeight: 78, borderRadius: 18, alignItems: 'center', justifyContent: 'center', gap: 4, backgroundColor: isSelected ? INK : 'transparent', borderWidth: isToday && !isSelected ? 1.5 : 0, borderColor: ORANGE }}>
                <HText size={11} color={isSelected ? Brand.mutedOnDark : Palette.textSecondary} numberOfLines={1}>{date.toLocaleDateString(locale, { weekday: 'short' })}</HText>
                <HText font="display" weight="bold" size={18} color={isSelected ? Brand.white : Brand.graphite}>{String(date.getDate())}</HText>
                <View style={{ flexDirection: 'row', gap: 4, height: 8, alignItems: 'center' }}>
                  {d.departures > 0 ? <View style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: isSelected ? '#EC7A45' : ORANGE }} /> : null}
                  {d.returns > 0 ? <View style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: isSelected ? Brand.white : INK }} /> : null}
                </View>
              </Pressable>
            );
          })}
        </View>

        {/* La journée choisie */}
        <View style={{ borderTopWidth: 1, borderTopColor: '#EEEEEC', padding: 16, gap: 12 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
            <HText weight="bold" size={14} color={Brand.graphite} style={{ textTransform: 'capitalize', flexShrink: 1 }}>{selectedTitle}</HText>
            <View style={{ flexDirection: 'row', gap: 12 }}>
              <Legend color={ORANGE} label={t('accueil.home.agenda.departure')} />
              <Legend color={INK} label={t('accueil.home.agenda.return')} />
            </View>
          </View>

          {events.length === 0 ? (
            <Pressable onPress={() => router.push({ pathname: '/locations/nouveau', params: { date: selected, endDate: addDays(selected, 1) } })} accessibilityRole="button"
              style={{ minHeight: 56, borderRadius: 16, borderWidth: 1.5, borderStyle: 'dashed', borderColor: '#C9C9C6', paddingHorizontal: 14, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
              <HText size={13} color={Palette.textSecondary} style={{ flex: 1 }}>{t('accueil.home.agenda.nothing')}</HText>
              <HText weight="bold" size={13} color={ORANGE}>{t('accueil.home.agenda.book')}</HText>
            </Pressable>
          ) : (
            <View>
              {events.map((event, i) => {
                const vehicle = vehicleById.get(event.rental.vehicleId);
                const customer = customerById.get(event.rental.customerId);
                const departure = event.kind === 'departure';
                const last = i === events.length - 1;
                return (
                  <Pressable key={`${event.rental.id}-${event.kind}`} onPress={() => router.push({ pathname: '/locations/[id]', params: { id: event.rental.id } })} accessibilityRole="button" style={{ flexDirection: 'row', gap: 12, minHeight: 64 }}>
                    <View style={{ width: 46, paddingTop: 2 }}>
                      <HText font="display" weight="bold" size={14} color={Brand.graphite}>{new Date(event.at).toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit' })}</HText>
                    </View>
                    <View style={{ alignItems: 'center', width: 14 }}>
                      <View style={{ width: 12, height: 12, borderRadius: 6, marginTop: 4, backgroundColor: departure ? ORANGE : INK }} />
                      {!last ? <View style={{ flex: 1, width: 2, backgroundColor: '#EEEEEC', marginTop: 2 }} /> : null}
                    </View>
                    <View style={{ flex: 1, minWidth: 0, paddingBottom: last ? 0 : 14, gap: 2 }}>
                      <HText weight="bold" size={14} color={Brand.graphite} numberOfLines={1}>{vehicle ? displayName(vehicle) : t('locations.unknownVehicle')}</HText>
                      <HText size={12} color={Palette.textSecondary} numberOfLines={1}>{`${departure ? t('accueil.home.agenda.departure') : t('accueil.home.agenda.return')} · ${customer?.nomComplet ?? t('locations.unknownCustomer')}`}</HText>
                    </View>
                  </Pressable>
                );
              })}
            </View>
          )}
        </View>
      </View>

      <View style={{ flexDirection: 'row', gap: 10 }}>
        <Tile icon="hourglass-outline" value={pendingConfirmation} label={t('accueil.home.agenda.toConfirm')} onPress={() => onOpenFocus('pending')} />
        <Tile icon="calendar-outline" value={upcoming7Days} label={t('accueil.home.agenda.upcoming')} onPress={() => onOpenFocus('upcoming')} />
      </View>
    </View>
  );
}

function Legend({ color, label }: { color: string; label: string }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
      <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: color }} />
      <HText size={11} color={Palette.textSecondary}>{label}</HText>
    </View>
  );
}

function Tile({ icon, value, label, onPress }: { icon: keyof typeof Ionicons.glyphMap; value: number; label: string; onPress: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${value} ${label}`}
      style={{ flex: 1, minHeight: 68, flexDirection: 'row', alignItems: 'center', gap: 12, borderWidth: 1, borderColor: Palette.border, borderRadius: 18, padding: 14, backgroundColor: Palette.card }}
    >
      <View style={{ width: 40, height: 40, borderRadius: 12, backgroundColor: Palette.surface, alignItems: 'center', justifyContent: 'center' }}>
        <Ionicons name={icon} size={18} color={Palette.textPrimary} />
      </View>
      <View style={{ flexShrink: 1, gap: 2 }}>
        <HText font="display" weight="semibold" size={20} style={{ lineHeight: 22 }}>{String(value)}</HText>
        <HText size={12} color={Palette.textSecondary} numberOfLines={2}>{label}</HText>
      </View>
    </Pressable>
  );
}
