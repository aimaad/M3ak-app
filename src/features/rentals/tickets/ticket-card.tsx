import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { Linking, Pressable, View } from 'react-native';

import { Palette } from '@/constants/theme';
import { HText, MicroLabel } from '@/features/dashboard/home-ui';
import { whatsappLink } from '@/features/rentals/booking/confirmation-message';
import { CompactPlate } from '@/features/rentals/booking/ui';
import { useLanguage } from '@/i18n/use-language';

import { dayMonth, weekdayTime } from './format';
import { actionOf, clockOf, contractToSign, dayOfRental, formatCountdown, kindOf, LOOKS, progressOf, type TicketRow } from './model';

const NOTCH = 18;

/** Un billet de location : corps (client, dates, voiture), perforation, talon coloré (compteur, note, barre, boutons). */
export function TicketCard({ row, nowMs }: { row: TicketRow; nowMs: number }) {
  const { t, language } = useLanguage();
  const kind = kindOf(row.displayStatus);
  const look = LOOKS[kind];
  const clock = clockOf(row, nowMs);
  const action = actionOf(row);
  const name = row.customerName ?? t('locations.tickets.unknownClient');
  const open = () => router.push(`/locations/${row.id}` as never);

  const clockText = clock.mode === 'text'
    ? clock.key === 'retention' && row.amountsVisible && row.retained !== null
      ? t('locations.tickets.clock.retentionAmount', { amount: row.retained })
      : t(`locations.tickets.clock.${clock.key}`)
    : formatCountdown(clock.seconds);

  let note: string | null = null;
  if (kind === 'late') note = t('locations.tickets.note.notReturned');
  else if (kind === 'today') note = t('locations.tickets.note.today');
  else if (kind === 'run') { const d = dayOfRental(row, nowMs); note = t('locations.tickets.note.day', { day: d.day, total: d.total }); }
  else if (kind === 'next') note = contractToSign(row) ? t('locations.tickets.note.contractToSign') : row.amountsVisible && row.caution ? t('locations.tickets.note.deposit', { amount: row.caution }) : null;
  else if (kind === 'done') note = t('locations.tickets.note.closed');

  const phone = row.customerPhone;
  const call = () => { if (phone) void Linking.openURL(`tel:${phone}`); };
  const wa = () => {
    if (!phone) return;
    void Linking.openURL(whatsappLink(phone, t('locations.tickets.whatsappMessage', { name, numero: row.numero, vehicle: row.vehicleLabel })));
  };
  const main = () => {
    if (action.call) call();
    router.push(action.href as never);
  };
  const showContact = !!phone && kind !== 'cancelled';

  return (
    <View style={{ marginBottom: 14 }}>
      <Pressable
        onPress={open}
        accessibilityRole="button"
        accessibilityLabel={`${name}, ${row.numero}, ${t(`locations.tickets.label.${kind}`)}`}
        style={{ backgroundColor: Palette.card, borderWidth: 1, borderColor: look.edge, borderRadius: 18, borderTopWidth: 4, borderTopColor: look.accent, padding: 16, gap: 12 }}
      >
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
          <HText weight="semibold" size={15} numberOfLines={1} style={{ flex: 1 }}>{name.toLocaleUpperCase()}</HText>
          <HText size={12} color={Palette.textSecondary}>{row.numero}</HText>
        </View>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          <View style={{ flex: 1 }}>
            <HText font="display" weight="semibold" size={22}>{dayMonth(row.start, language)}</HText>
            <HText size={12} color={Palette.textSecondary}>{weekdayTime(row.start, language)}</HText>
          </View>
          <View style={{ flex: 1, alignItems: 'center' }}>
            <View style={{ alignSelf: 'stretch', borderTopWidth: 1.5, borderStyle: 'dashed', borderColor: look.edge }} />
            <HText size={11} color={Palette.textSecondary} style={{ marginTop: 2 }}>{t('locations.tickets.days', { count: row.days })}</HText>
          </View>
          <View style={{ flex: 1, alignItems: 'flex-end' }}>
            <HText font="display" weight="semibold" size={22}>{dayMonth(row.end, language)}</HText>
            <HText size={12} color={Palette.textSecondary}>{weekdayTime(row.end, language)}</HText>
          </View>
        </View>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
          <HText weight="medium" size={13} numberOfLines={1} style={{ flex: 1 }}>{row.vehicleLabel}</HText>
          <CompactPlate plate={row.plate} />
        </View>
      </Pressable>

      {/* Perforation : deux encoches (couleur du fond) et ligne en tirets. */}
      <View style={{ height: NOTCH, marginTop: -1, justifyContent: 'center' }} pointerEvents="none">
        <View style={{ marginHorizontal: NOTCH, borderTopWidth: 1.5, borderStyle: 'dashed', borderColor: look.edge }} />
        <View style={{ position: 'absolute', start: -NOTCH / 2, width: NOTCH, height: NOTCH, borderRadius: NOTCH / 2, backgroundColor: Palette.background, borderWidth: 1, borderColor: look.edge }} />
        <View style={{ position: 'absolute', end: -NOTCH / 2, width: NOTCH, height: NOTCH, borderRadius: NOTCH / 2, backgroundColor: Palette.background, borderWidth: 1, borderColor: look.edge }} />
      </View>

      <View style={{ marginTop: -1, backgroundColor: look.stub, borderWidth: 1, borderTopWidth: 0, borderColor: look.edge, borderBottomLeftRadius: 18, borderBottomRightRadius: 18, padding: 16, gap: 10 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: look.accent }} />
          <MicroLabel color={look.label} size={10}>{t(`locations.tickets.label.${kind}`)}</MicroLabel>
        </View>
        <View style={{ flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', gap: 8 }}>
          <HText
            font={clock.mode === 'text' ? 'text' : 'display'}
            weight="semibold"
            size={clock.mode === 'text' ? 16 : 22}
            color={look.clock}
            style={clock.mode === 'text' ? undefined : { writingDirection: 'ltr' }}
          >
            {clockText}
          </HText>
          {note ? <HText size={12} color={Palette.textSecondary}>{note}</HText> : null}
        </View>
        <View style={{ height: 4, borderRadius: 2, backgroundColor: '#E2E4E5', overflow: 'hidden' }} accessibilityRole="progressbar">
          <View style={{ height: 4, width: `${progressOf(row, nowMs)}%`, backgroundColor: look.bar, alignSelf: 'flex-start' }} />
        </View>
        <View style={{ flexDirection: 'row', gap: 8 }}>
          {showContact ? (
            <>
              <Pressable onPress={call} accessibilityRole="button" accessibilityLabel={t('locations.tickets.call')} style={{ width: 46, height: 46, borderRadius: 14, borderWidth: 1, borderColor: look.edge, backgroundColor: Palette.card, alignItems: 'center', justifyContent: 'center' }}>
                <Ionicons name="call-outline" size={20} color={Palette.textPrimary} />
              </Pressable>
              <Pressable onPress={wa} accessibilityRole="button" accessibilityLabel={t('locations.tickets.whatsapp')} style={{ width: 46, height: 46, borderRadius: 14, borderWidth: 1, borderColor: look.edge, backgroundColor: Palette.card, alignItems: 'center', justifyContent: 'center' }}>
                <Ionicons name="logo-whatsapp" size={20} color={Palette.textPrimary} />
              </Pressable>
            </>
          ) : null}
          <Pressable onPress={main} accessibilityRole="button" style={{ flex: 1, minHeight: 46, borderRadius: 14, backgroundColor: look.ctaBg, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 12 }}>
            <HText weight="semibold" size={14} color={look.ctaFg}>{t(`locations.tickets.action.${action.labelKey}`)}</HText>
          </Pressable>
        </View>
      </View>
    </View>
  );
}
