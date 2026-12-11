import { router } from 'expo-router';
import { Pressable, View } from 'react-native';

import { Brand, Palette } from '@/constants/theme';
import { HText } from '@/features/dashboard/home-ui';
import { displayCase } from '@/features/vehicles/detail/names';
import { isolatePlate } from '@/features/vehicles/plate-bidi';
import { useLanguage } from '@/i18n/use-language';

import type { AvailabilityBlocker, AvailabilityItem } from './types';

const dayKey = (iso: string) => {
  const d = new Date(iso);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

/** « Réserver » : ouvre la nouvelle réservation avec la voiture et les dates déjà remplies (le serveur de la base reste juge à l'enregistrement). */
export function bookParams(vehicleId: string, start: string, end: string) {
  return { vehicleId, date: dayKey(start), endDate: dayKey(end) };
}

function Card({ item }: { item: AvailabilityItem }) {
  const { t, language } = useLanguage();
  const locale = language === 'ar' ? 'ar-MA' : 'fr-FR';
  const day = (iso: string) => new Date(iso).toLocaleDateString(locale, { day: 'numeric', month: 'short' });
  const dayTime = (iso: string) => new Date(iso).toLocaleString(locale, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
  const reason = (b: AvailabilityBlocker) =>
    b.kind === 'rental' ? (b.until ? t(b.customer ? 'chatAvailability.rentalUntilBy' : 'chatAvailability.rentalUntil', { date: dayTime(b.until), customer: b.customer ?? '' }) : t('chatAvailability.rentalUntil', { date: '—' }))
    : t(`chatAvailability.${b.kind}`);
  const book = (start: string, end: string) => router.push({ pathname: '/locations/nouveau', params: bookParams(item.vehicleId, start, end) });
  const period = { from: day(item.periodStart), to: day(item.periodEnd) };

  return (
    <View style={{ backgroundColor: Palette.card, borderWidth: 1, borderColor: Palette.border, borderRadius: 14, padding: 12, gap: 8 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: item.free ? Palette.success : Palette.error }} />
        <View style={{ flex: 1 }}>
          <HText weight="semibold" size={14} numberOfLines={1}>{`${displayCase(item.title)}${item.plate ? ` · ${isolatePlate(item.plate)}` : ''}`}</HText>
          <HText size={12} color={item.free ? Palette.success : Palette.error}>{t(item.free ? 'chatAvailability.free' : 'chatAvailability.busy', period)}</HText>
        </View>
      </View>

      {item.blockers.map((blocker, index) => (
        <View key={index} style={{ gap: 2 }}>
          <HText size={12} color={Palette.textSecondary}>{reason(blocker)}</HText>
          {blocker.toReassign ? <HText weight="medium" size={12} color={Brand.parcInspect}>{t('chatAvailability.toReassign')}</HText> : null}
        </View>
      ))}
      {item.accessoryShort ? <HText size={12} color={Brand.parcInspect}>{t('chatAvailability.accessoryShort')}</HText> : null}

      {item.free && !item.accessoryShort ? (
        <Pressable onPress={() => book(item.periodStart, item.periodEnd)} accessibilityRole="button" style={{ minHeight: 44, justifyContent: 'center', alignSelf: 'flex-start', paddingHorizontal: 16, borderRadius: 22, backgroundColor: Brand.graphite }}>
          <HText weight="semibold" size={13} color={Brand.white}>{t('chatAvailability.book')}</HText>
        </Pressable>
      ) : item.nextSlot ? (
        <View style={{ gap: 6 }}>
          <HText weight="medium" size={13}>{t('chatAvailability.nextSlot', { from: dayTime(item.nextSlot.start), to: dayTime(item.nextSlot.end) })}</HText>
          <Pressable onPress={() => book(item.nextSlot!.start, item.nextSlot!.end)} accessibilityRole="button" style={{ minHeight: 44, justifyContent: 'center', alignSelf: 'flex-start', paddingHorizontal: 16, borderRadius: 22, backgroundColor: Brand.graphite }}>
            <HText weight="semibold" size={13} color={Brand.white}>{t('chatAvailability.bookSlot')}</HText>
          </Pressable>
        </View>
      ) : (
        <HText size={12} color={Palette.textSecondary}>{t('chatAvailability.noSlot')}</HText>
      )}
    </View>
  );
}

export function AvailabilityCardView({ items }: { items: AvailabilityItem[] }) {
  return (
    <View style={{ gap: 10 }}>
      {items.map((item) => (
        <Card key={item.vehicleId} item={item} />
      ))}
    </View>
  );
}
