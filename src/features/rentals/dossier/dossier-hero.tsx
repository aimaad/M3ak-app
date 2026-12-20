import { Ionicons } from '@expo/vector-icons';
import { router, useIsFocused } from 'expo-router';
import type { ReactNode } from 'react';
import { Pressable, View } from 'react-native';

import { Brand } from '@/constants/theme';
import { HText } from '@/features/dashboard/home-ui';
import { initialsOf } from '@/features/rentals/late/model';
import { VehicleTile } from '@/features/rentals/late/late-ticket';
import { dayMonth, weekdayTime } from '@/features/rentals/tickets/format';
import { useNowTicker } from '@/features/rentals/tickets/hooks';
import { clockOf, formatCountdown, kindOf, progressOf, type TicketRow } from '@/features/rentals/tickets/model';
import { useLanguage } from '@/i18n/use-language';

const MUTED = '#9AA4A8';

/**
 * Le même bandeau sombre que la fiche « en retard », pour tous les autres statuts :
 * l'état et son compte à rebours, les dates, puis le client et la voiture côte à côte (un toucher ouvre leur fiche).
 */
export function DossierHero({ row, customerId, customerSub, vehiclePhotoPath, canAddPhoto, closedText, info, extra }: {
  row: TicketRow; customerId: string | null; customerSub: string | null; vehiclePhotoPath: string | null; canAddPhoto: boolean;
  /** Texte à la place du compte à rebours (dossier clôturé, annulée, retenue à valider…). */
  closedText: string | null; info: string; extra?: ReactNode;
}) {
  const { t, language } = useLanguage();
  const focused = useIsFocused();
  const kind = kindOf(row.displayStatus);
  const live = kind === 'run' || kind === 'today' || kind === 'next';
  const nowMs = useNowTicker(focused && live, 1000);
  const clock = clockOf(row, nowMs);
  const big = clock.mode === 'text' ? closedText ?? t(`locations.tickets.clock.${clock.key}`) : formatCountdown(clock.seconds);
  const name = row.customerName ?? t('locations.tickets.unknownClient');
  const progress = progressOf(row, nowMs);
  return (
    <View style={{ borderRadius: 30, backgroundColor: Brand.graphite, padding: 18, gap: 16 }}>
      <View style={{ gap: 4 }}>
        <HText weight="bold" size={11} color={Brand.orangeLight} track={0.14}>{t(`locations.tickets.label.${kind}`)}</HText>
        <HText font="display" weight="bold" size={clock.mode === 'text' ? 24 : 34} color={Brand.white} style={{ writingDirection: 'ltr', textAlign: language === 'ar' ? 'right' : 'left' }}>{big}</HText>
        {info ? <HText size={12} color={MUTED}>{info}</HText> : null}
      </View>

      <View style={{ gap: 8 }}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-end', gap: 10 }}>
          <View style={{ gap: 2, flexShrink: 1 }}>
            <HText font="display" weight="bold" size={20} color={Brand.white}>{dayMonth(row.start, language).toLocaleUpperCase()}</HText>
            <HText size={11} color={MUTED}>{weekdayTime(row.start, language)}</HText>
          </View>
          <HText weight="bold" size={11} color={MUTED}>{t('locations.tickets.days', { count: row.days })}</HText>
          <View style={{ gap: 2, flexShrink: 1, alignItems: 'flex-end' }}>
            <HText font="display" weight="bold" size={20} color={Brand.white}>{dayMonth(row.end, language).toLocaleUpperCase()}</HText>
            <HText size={11} color={MUTED}>{weekdayTime(row.end, language)}</HText>
          </View>
        </View>
        <View style={{ height: 4, borderRadius: 2, backgroundColor: 'rgba(255,255,255,0.18)', overflow: 'hidden', flexDirection: 'row' }}>
          <View style={{ width: `${progress}%`, backgroundColor: Brand.orangeLight }} />
        </View>
      </View>

      <View style={{ height: 1, backgroundColor: 'rgba(255,255,255,0.12)' }} />

      <View style={{ flexDirection: 'row', gap: 10 }}>
        <Pressable
          onPress={() => customerId && router.push({ pathname: '/clients/[id]', params: { id: customerId } })} disabled={!customerId}
          accessibilityRole="button" accessibilityLabel={`${name}, ${t('locations.late.client.docs')}`}
          style={{ flex: 1, borderRadius: 20, backgroundColor: 'rgba(255,255,255,0.08)', padding: 12, gap: 10 }}>
          <View style={{ width: 52, height: 52, borderRadius: 26, borderWidth: 2.5, borderColor: Brand.orange, backgroundColor: '#2D3437', alignItems: 'center', justifyContent: 'center' }}>
            <HText font="display" weight="bold" size={18} color={Brand.white}>{initialsOf(name)}</HText>
          </View>
          <View style={{ gap: 2 }}>
            <HText font="display" weight="bold" size={16} color={Brand.white} numberOfLines={2}>{name}</HText>
            {customerSub ? <HText size={11} color={MUTED} style={{ writingDirection: 'ltr', textAlign: language === 'ar' ? 'right' : 'left' }}>{customerSub}</HText> : null}
          </View>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 32, borderRadius: 16, paddingHorizontal: 10, backgroundColor: Brand.white, alignSelf: 'flex-start' }}>
            <Ionicons name="id-card-outline" size={15} color={Brand.graphite} />
            <HText weight="bold" size={12} color={Brand.graphite}>{t('locations.late.client.open')}</HText>
          </View>
        </Pressable>
        {row.vehicleId ? <VehicleTile photoPath={vehiclePhotoPath} name={row.vehicleLabel} plate={row.plate} vehicleId={row.vehicleId} canAddPhoto={canAddPhoto} /> : null}
      </View>
      {extra}
    </View>
  );
}
