import { Ionicons } from '@expo/vector-icons';
import { memo, useState } from 'react';
import { Image, Linking, Pressable, View } from 'react-native';
import Animated, { Easing, FadeIn, LinearTransition, useReducedMotion } from 'react-native-reanimated';
import Svg, { Circle, Line } from 'react-native-svg';
import { router } from 'expo-router';

import { Brand, Palette } from '@/constants/theme';
import { HText } from '@/features/dashboard/home-ui';
import { whatsappLink } from '@/features/rentals/booking/confirmation-message';
import { CompactPlate } from '@/features/rentals/booking/ui';
import { useSignedUrl } from '@/features/storage/hooks';
import { VEHICLE_PHOTOS_BUCKET } from '@/features/vehicles/api';
import { displayCase } from '@/features/vehicles/detail/names';
import { DEFAULT_VEHICLE_IMAGE } from '@/features/vehicles/vehicle-image';
import { useLanguage } from '@/i18n/use-language';

import { noteReminderCall } from './api';
import { dayMonthCaps, dayMonth, weekdayHour } from './format';
import { kindOf, progressOf, type TicketRow } from './model';
import { actionOf, chipsOf, hms, isUrgent, keyInfo, ringOf } from './wallet';
import { lookOf, openLookOf, type WalletLook } from './wallet-style';

const OVERLAP = 18;
const EASE = Easing.bezier(0.2, 0.8, 0.2, 1);
const RING = 40;
const R = 17;
const CIRC = 2 * Math.PI * R;

/** Anneau de statut (40 px) : avancement du séjour autour d'une icône. */
function StatusRing({ row, nowMs, look }: { row: TicketRow; nowMs: number; look: WalletLook }) {
  const kind = kindOf(row.displayStatus);
  const accent = look.dark ? Brand.orangeLight : Brand.orange;
  const ring = ringOf(row, nowMs);
  const orange = Brand.orange;
  const track = kind === 'late' ? orange : look.dark ? 'rgba(255,255,255,0.14)' : Palette.border;
  const color = kind === 'late' ? orange : kind === 'close' ? accent : look.dark ? Brand.white : Brand.graphite;
  const glyphColor = kind === 'late' ? Brand.white : kind === 'close' ? accent : look.fg;
  return (
    <View style={{ width: RING, height: RING }} accessible={false} importantForAccessibility="no-hide-descendants">
      <Svg width={RING} height={RING} viewBox="0 0 40 40">
        <Circle cx={20} cy={20} r={R} fill={ring.style === 'solid' ? orange : 'none'} stroke={track} strokeWidth={3} />
        {ring.style !== 'empty' && ring.style !== 'solid' ? (
          <Circle cx={20} cy={20} r={R} fill="none" stroke={color} strokeWidth={3} strokeLinecap="round" strokeDasharray={`${(CIRC * ring.ratio).toFixed(1)} ${CIRC.toFixed(1)}`} transform="rotate(-90 20 20)" />
        ) : null}
        {kind === 'cancelled' ? <Line x1={10} y1={30} x2={30} y2={10} stroke={look.muted} strokeWidth={2.5} strokeLinecap="round" /> : null}
      </Svg>
      <View style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, alignItems: 'center', justifyContent: 'center' }}>
        <HText weight="bold" size={14} color={glyphColor}>{ring.glyph}</HText>
      </View>
    </View>
  );
}

/** Photo principale du véhicule (Ma Flotte), sinon l'image BIBIP par défaut. Jamais les photos d'état des lieux. */
function Hero({ row, name, canAddPhoto, gray }: { row: TicketRow; name: string; canAddPhoto: boolean; gray: boolean }) {
  const { t } = useLanguage();
  const { data: url } = useSignedUrl(VEHICLE_PHOTOS_BUCKET, row.photoPath ?? undefined);
  const [failed, setFailed] = useState<string | null>(null);
  const remote = !!url && failed !== url;
  const hasPhoto = !!row.photoPath && remote;
  return (
    <View style={{ height: 172, borderRadius: 18, overflow: 'hidden', backgroundColor: Brand.graphite }} accessible accessibilityRole="image" accessibilityLabel={t(hasPhoto ? 'locations.wallet.photo.a11yPhoto' : 'locations.wallet.photo.a11yDefault', { name })}>
      <Image source={hasPhoto ? { uri: url } : DEFAULT_VEHICLE_IMAGE} resizeMode="cover" onError={() => url && setFailed(url)} style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, width: '100%', height: '100%' }} />
      {gray ? <View pointerEvents="none" style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, backgroundColor: '#808080', mixBlendMode: 'saturation' }} /> : null}
      <View pointerEvents="none" style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: 70, backgroundColor: 'rgba(20,24,25,0.55)' }} />
      {!hasPhoto && canAddPhoto && row.vehicleId ? (
        <Pressable onPress={() => router.push(`/flotte/${row.vehicleId}` as never)} accessibilityRole="button" accessibilityLabel={t('locations.wallet.photo.add')} hitSlop={8} style={{ position: 'absolute', right: 10, top: 10, minHeight: 32, borderRadius: 16, backgroundColor: 'rgba(255,255,255,0.18)', paddingHorizontal: 12, justifyContent: 'center' }}>
          <HText weight="semibold" size={11} color={Brand.white}>{t('locations.wallet.photo.add')}</HText>
        </Pressable>
      ) : null}
      <View style={{ position: 'absolute', left: 12, bottom: 10, right: 12, flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <HText weight="bold" size={13} color={Brand.white} numberOfLines={1} style={{ flexShrink: 1 }}>{name}</HText>
        <CompactPlate plate={row.plate} />
      </View>
    </View>
  );
}

type Props = { row: TicketRow; nowMs: number; index: number; open: boolean; onToggle: () => void; canAddPhoto: boolean };

/** Un billet du portefeuille : fermé (statut, client, voiture, information clé) ou ouvert (photo, départ/retour, pastilles, boutons). */
function WalletTicketBase({ row, nowMs, index, open, onToggle, canAddPhoto }: Props) {
  const { t, language } = useLanguage();
  const reduce = useReducedMotion();
  const kind = kindOf(row.displayStatus);
  const look = open ? openLookOf(kind) : lookOf(kind);
  const accent = look.dark ? Brand.orangeLight : Brand.orange;
  const urgent = isUrgent(kind);
  const info = keyInfo(row, nowMs);
  const action = actionOf(row, nowMs);
  const name = row.customerName ?? t('locations.wallet.unknownClient');
  const car = displayCase(row.vehicleLabel);
  const dates = `${dayMonth(row.start, language)} ${language === 'ar' ? '←' : '→'} ${dayMonth(row.end, language)}`;
  const statusKey = kind === 'today' ? 'run' : kind;
  const statusLabel = t(`locations.wallet.status.${statusKey}`);
  const phone = row.customerPhone;
  const call = () => { if (phone) void Linking.openURL(`tel:${phone}`); };
  const whats = () => { if (phone) void Linking.openURL(whatsappLink(phone, t('locations.wallet.whatsappMessage', { name, numero: row.numero, vehicle: car }))); };
  const main = () => {
    if (action.call) { call(); void noteReminderCall(row.id).catch(() => undefined); }
    router.push(action.href as never);
  };
  const pulseOn = kind === 'late' && Math.floor(nowMs / 1000) % 2 === 0;

  const cancelledDate = dayMonth(row.cancelledAt ?? row.end, language);
  const big = kind === 'cancelled' ? cancelledDate : info.mode === 'countdown' ? hms(info.seconds) : info.mode === 'key' ? t(`locations.wallet.bigKey.${info.bigKey}`) : info.big;
  // Billet annulé fermé : la date d'annulation en grand, le motif (ou « annulée ») en dessous.
  const smallText = kind === 'cancelled' ? (row.cancelReason ?? t('locations.wallet.small.cancelled')) : t(`locations.wallet.small.${info.small}`);
  const bigLong = info.mode !== 'countdown' && big.length > 4;
  const bigColor = kind === 'late' ? accent : look.fg;
  const chips = chipsOf(row).map((c) => t(`locations.wallet.chips.${c.key}`, { ...c.params, date: c.params?.at ? dayMonth(String(c.params.at), language) : undefined }));
  const progress = kind === 'late' || kind === 'close' ? 100 : kind === 'run' || kind === 'today' ? progressOf(row, nowMs) : kind === 'done' ? 100 : 0;
  const barColor = urgent ? accent : look.fg;

  return (
    <Animated.View
      layout={reduce ? undefined : LinearTransition.duration(450).easing(EASE)}
      style={{ marginTop: index === 0 ? 0 : -OVERLAP, zIndex: index + 1, borderRadius: 22, overflow: 'hidden', backgroundColor: look.bg, borderWidth: open ? 2 : look.dark ? 0 : 1, borderColor: open ? Brand.orange : Palette.border,
        shadowColor: Palette.shadow, shadowOpacity: open ? 0.3 : look.dark ? 0.2 : 0.08, shadowRadius: open ? 16 : 9, shadowOffset: { width: 0, height: open ? -2 : -6 }, elevation: open ? 10 : 2 }}
    >
      <Pressable
        onPress={open ? main : onToggle}
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        accessibilityLabel={t('locations.wallet.a11yTicket', { status: statusLabel, name, vehicle: car, from: dayMonth(row.start, language), to: dayMonth(row.end, language) })}
        style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingTop: 14, paddingBottom: 22, minHeight: 76 }}
      >
        <StatusRing row={row} nowMs={nowMs} look={look} />
        <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            {kind === 'late' ? <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: accent, opacity: pulseOn ? 1 : 0.35 }} /> : null}
            <HText weight="bold" size={10} track={0.14} color={urgent ? accent : look.dark ? Brand.mutedOnDark : Palette.textSecondary}>{statusLabel}</HText>
          </View>
          <HText weight="bold" size={15} color={look.fg} numberOfLines={1}>{name}</HText>
          <HText size={12} color={look.muted} numberOfLines={1}>{`${car} · ${dates}`}</HText>
        </View>
        <View style={{ alignItems: 'flex-end', gap: 1 }}>
          <HText font={info.mode === 'countdown' ? 'text' : 'display'} weight="bold" size={info.mode === 'countdown' ? 17 : bigLong ? 16 : 22} color={bigColor} style={info.mode === 'countdown' ? { fontVariant: ['tabular-nums'], writingDirection: 'ltr' } : undefined}>{big}</HText>
          <HText size={11} weight="semibold" color={look.muted} numberOfLines={1} style={kind === 'cancelled' ? { maxWidth: 120 } : undefined}>{smallText}</HText>
        </View>
      </Pressable>

      {open ? (
        <Animated.View entering={reduce ? undefined : FadeIn.duration(450).easing(EASE)}>
        {/* Carte ouverte : un appui n'importe où dans la carte ouvre la page suivante (comme le gros bouton). */}
        <Pressable onPress={main} accessible={false} style={{ paddingHorizontal: 16, paddingBottom: 18, marginTop: -8, gap: 14 }}>
          <Hero row={row} name={car} canAddPhoto={canAddPhoto} gray={kind === 'done' || kind === 'cancelled'} />
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 8 }}>
            <HText size={12} color={look.muted}>{t(row.photoPath ? 'locations.wallet.photo.fromFleet' : 'locations.wallet.photo.none')}</HText>
            <HText size={11} color={look.muted} style={{ fontVariant: ['tabular-nums'], writingDirection: 'ltr' }}>{row.numero}</HText>
          </View>
          <View style={{ height: 0, marginHorizontal: -16, borderTopWidth: 2, borderStyle: 'dashed', borderColor: look.perf, justifyContent: 'center' }}>
            <View style={{ position: 'absolute', left: -11, top: -12, width: 22, height: 22, borderRadius: 11, backgroundColor: Palette.background }} />
            <View style={{ position: 'absolute', right: -11, top: -12, width: 22, height: 22, borderRadius: 11, backgroundColor: Palette.background }} />
          </View>
          <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 10 }}>
            <View>
              <HText weight="bold" size={10} track={0.14} color={look.muted}>{t('locations.wallet.departure')}</HText>
              <HText font="display" weight="bold" size={24} color={look.fg}>{dayMonthCaps(row.start, language)}</HText>
              <HText size={12} color={look.muted}>{weekdayHour(row.start, language)}</HText>
            </View>
            <View style={{ flex: 1, alignItems: 'center', gap: 4, paddingBottom: 18 }}>
              <HText weight="bold" size={11} color={look.muted}>{t('locations.wallet.days', { count: row.days })}</HText>
              <View style={{ alignSelf: 'stretch', height: 4, borderRadius: 2, backgroundColor: look.track, overflow: 'hidden', flexDirection: 'row' }}>
                <View style={{ width: `${progress}%`, backgroundColor: barColor, borderRadius: 2 }} />
              </View>
            </View>
            <View style={{ alignItems: 'flex-end' }}>
              <HText weight="bold" size={10} track={0.14} color={look.muted}>{t('locations.wallet.return')}</HText>
              <HText font="display" weight="bold" size={24} color={look.fg}>{dayMonthCaps(row.end, language)}</HText>
              <HText size={12} color={look.muted}>{weekdayHour(row.end, language)}</HText>
            </View>
          </View>
          {kind === 'cancelled' ? (
            <View style={{ gap: 3 }}>
              <HText size={12} weight="semibold" color={look.fg}>{row.cancelledBy ? t('locations.wallet.cancelled.by', { name: row.cancelledBy, date: cancelledDate }) : t('locations.wallet.cancelled.at', { date: cancelledDate })}</HText>
              <HText size={12} color={look.muted}>{row.cancelReason ? t('locations.wallet.cancelled.reason', { reason: row.cancelReason }) : t('locations.wallet.cancelled.noReason')}</HText>
            </View>
          ) : null}
          {chips.length > 0 ? (
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
              {chips.map((label, i) => (
                <View key={`${label}-${i}`} style={{ height: 26, borderRadius: 13, paddingHorizontal: 10, justifyContent: 'center', backgroundColor: look.chipBg }}><HText weight="semibold" size={11} color={look.chipFg}>{label}</HText></View>
              ))}
            </View>
          ) : null}
          <View style={{ flexDirection: 'row', gap: 8 }}>
            {phone && kind !== 'cancelled' ? (
              <>
                <Pressable onPress={call} accessibilityRole="button" accessibilityLabel={t('locations.wallet.actions.call')} style={{ width: 48, height: 48, borderRadius: 16, borderWidth: 1, borderColor: look.ghostBorder, alignItems: 'center', justifyContent: 'center' }}>
                  <Ionicons name="call-outline" size={19} color={look.fg} />
                </Pressable>
                <Pressable onPress={whats} accessibilityRole="button" accessibilityLabel={t('locations.wallet.actions.whatsapp')} style={{ width: 48, height: 48, borderRadius: 16, borderWidth: 1, borderColor: look.ghostBorder, alignItems: 'center', justifyContent: 'center' }}>
                  <Ionicons name="logo-whatsapp" size={19} color={look.fg} />
                </Pressable>
              </>
            ) : null}
            <Pressable onPress={main} accessibilityRole="button" style={{ flex: 1, height: 48, borderRadius: 16, backgroundColor: urgent ? Brand.orange : look.ctaBg, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 12 }}>
              <HText weight="bold" size={14} color={urgent ? Brand.white : look.ctaFg}>{t(`locations.wallet.actions.${action.labelKey}`)}</HText>
            </Pressable>
          </View>
          <Pressable onPress={onToggle} hitSlop={10} accessibilityRole="button" accessibilityLabel={t('locations.wallet.closeTicket')} style={{ alignSelf: 'center', width: 56, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: look.ghostBorder, marginTop: -4 }}>
            <Ionicons name="chevron-up" size={20} color={look.fg} />
          </Pressable>
        </Pressable>
        </Animated.View>
      ) : null}
    </Animated.View>
  );
}

export const WalletTicket = memo(WalletTicketBase);
