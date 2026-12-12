import { Ionicons } from '@expo/vector-icons';
import { router, useIsFocused } from 'expo-router';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { ActivityIndicator, Alert, AppState, Image, Linking, Pressable, ScrollView, Switch, TextInput, View } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useReducedMotion, useSharedValue, withRepeat, withTiming } from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ThemedView } from '@/components/themed-view';
import { Brand, Palette } from '@/constants/theme';
import { HText, MicroLabel } from '@/features/dashboard/home-ui';
import type { Customer } from '@/features/customers/types';
import { noteReminderCall } from '@/features/rentals/tickets/api';
import { AddPaymentForm } from '@/features/payments/add-payment-form';
import type { Payment } from '@/features/payments/types';
import { whatsappLink } from '@/features/rentals/booking/confirmation-message';
import { CompactPlate } from '@/features/rentals/booking/ui';
import { CardTitle, Card as FicheCard, HistoryRow, PhotoThumb } from '@/features/rentals/fiche/fiche-ui';
import type { HistoryAuthor } from '@/features/rentals/fiche/model';
import { dayMonth, dayMonthCaps, weekdayTime } from '@/features/rentals/tickets/format';
import { useNowTicker } from '@/features/rentals/tickets/hooks';
import type { Rental } from '@/features/rentals/types';
import { useSignedUrl } from '@/features/storage/hooks';
import { VEHICLE_PHOTOS_BUCKET } from '@/features/vehicles/api';
import { DEFAULT_VEHICLE_IMAGE } from '@/features/vehicles/vehicle-image';
import { useLanguage } from '@/i18n/use-language';

import { useLateActions, useLateOverview } from './hooks';
import { issueNonReturnZip } from './file-pdf';
import { issueNoticePdf } from './notice-pdf';
import {
  confirmKeyFor, feeSentence, fillTemplate, firstNameOf, fuelWord, initialsOf, ladderOf, lateHistory, lateSpan, maskPhone, minutesLateNow,
  moroccoDateTime, moroccoRelative, moroccoTime, paymentLine, type CallResult,
} from './model';

const ORANGE_SOFT_BG = '#FFF1EA';
const ORANGE_SOFT_FG = '#A8431A';
const GREY_SOFT_BG = '#F6F6F5';
const BUBBLE_BG = '#E8F6EE';
const BUBBLE_FG = '#1E3A2B';
const MUTED_ON_DARK = '#9AA4A8';

export type LateTicketProps = {
  rental: Rental;
  customer: Customer | null;
  vehicleLabel: string;
  plate: string;
  vehiclePhotoPath: string | null;
  agencyName: string;
  canAddPhoto: boolean;
  canCollect: boolean;
  /** Propriétaire : seul à pouvoir préparer une mise en demeure ou un dossier de non-restitution. */
  isOwner: boolean;
  agencyDetails: Parameters<typeof issueNoticePdf>[0]['details'];
  contract: { id: string; numero: string } | null;
  contractSignedAt: string | null;
  departure: { exists: boolean; km: number | null; fuelEighths: number | null; photos: { id: string; url: string }[]; damages: number | null };
  authors: HistoryAuthor[];
  onBack: () => void;
  onStartReturn: () => void;
  onExtend: () => void;
  onPaymentRecorded: (payment: Payment) => void;
};

const dateTimeLocal = (iso: string, language: string) => `${weekdayTime(iso, language).split(' · ')[0]} ${dayMonth(iso, language)} · ${weekdayTime(iso, language).split(' · ')[1]}`;
const money = (n: number) => Math.round(n).toLocaleString('fr-FR');

// ---------------------------------------------------------------- briques

function Halo({ children }: { children: ReactNode }) {
  const reduce = useReducedMotion();
  const pulse = useSharedValue(0);
  useEffect(() => {
    if (reduce) return undefined;
    pulse.value = withRepeat(withTiming(1, { duration: 1400, easing: Easing.inOut(Easing.quad) }), -1, true);
    return undefined;
  }, [reduce, pulse]);
  const haloStyle = useAnimatedStyle(() => ({ transform: [{ scale: 1.05 + pulse.value * 0.3 }], opacity: 0.35 - pulse.value * 0.2 }));
  return (
    <View style={{ width: 46, height: 46 }} accessible={false} importantForAccessibility="no-hide-descendants">
      {reduce ? null : <Animated.View style={[{ position: 'absolute', left: 0, top: 0, width: 46, height: 46, borderRadius: 23, backgroundColor: Brand.orangeLight }, haloStyle]} />}
      {children}
    </View>
  );
}

function Hero({ photoPath, name, plate, vehicleId, canAddPhoto }: { photoPath: string | null; name: string; plate: string; vehicleId: string; canAddPhoto: boolean }) {
  const { t } = useLanguage();
  const { data: url } = useSignedUrl(VEHICLE_PHOTOS_BUCKET, photoPath ?? undefined);
  const [failed, setFailed] = useState<string | null>(null);
  const hasPhoto = !!photoPath && !!url && failed !== url;
  const openCar = () => router.push(`/flotte/${vehicleId}` as never);
  return (
    <View style={{ height: 150, borderRadius: 18, overflow: 'hidden', backgroundColor: Brand.graphite }} accessible accessibilityRole="image" accessibilityLabel={`${t('locations.late.photoA11y')} ${name}`}>
      <Image source={hasPhoto ? { uri: url } : DEFAULT_VEHICLE_IMAGE} resizeMode="cover" onError={() => url && setFailed(url)} style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, width: '100%', height: '100%' }} />
      <View pointerEvents="none" style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: 70, backgroundColor: 'rgba(20,24,25,0.55)' }} />
      {!hasPhoto && canAddPhoto ? (
        <Pressable onPress={openCar} accessibilityRole="button" accessibilityLabel={t('locations.wallet.photo.add')} hitSlop={8} style={{ position: 'absolute', end: 10, top: 10, minHeight: 32, borderRadius: 16, backgroundColor: 'rgba(255,255,255,0.18)', paddingHorizontal: 12, justifyContent: 'center' }}>
          <HText weight="semibold" size={11} color={Brand.white}>{t('locations.wallet.photo.add')}</HText>
        </Pressable>
      ) : null}
      <View style={{ position: 'absolute', start: 12, end: 12, bottom: 10, flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <HText weight="bold" size={14} color={Brand.white} numberOfLines={1} style={{ flexShrink: 1 }}>{name}</HText>
        <CompactPlate plate={plate} />
        <Pressable onPress={openCar} accessibilityRole="button" hitSlop={8} style={{ marginStart: 'auto', minHeight: 28, borderRadius: 14, backgroundColor: 'rgba(255,255,255,0.18)', paddingHorizontal: 10, justifyContent: 'center' }}>
          <HText weight="semibold" size={11} color={Brand.white}>{t('locations.late.carLink')}</HText>
        </Pressable>
      </View>
    </View>
  );
}

function Notches() {
  return (
    <View style={{ height: 24, justifyContent: 'center', marginVertical: 14 }} pointerEvents="none">
      <View style={{ borderTopWidth: 2, borderStyle: 'dashed', borderColor: '#3A4246' }} />
      <View style={{ position: 'absolute', start: -12, width: 24, height: 24, borderRadius: 12, backgroundColor: Palette.background }} />
      <View style={{ position: 'absolute', end: -12, width: 24, height: 24, borderRadius: 12, backgroundColor: Palette.background }} />
    </View>
  );
}

function SmallButton({ label, onPress, solid, disabled, flex = true }: { label: string; onPress: () => void; solid?: boolean; disabled?: boolean; flex?: boolean }) {
  return (
    <Pressable onPress={onPress} disabled={disabled} accessibilityRole="button" accessibilityState={{ disabled: !!disabled }} style={{ flex: flex ? 1 : undefined, minHeight: 44, borderRadius: 13, paddingHorizontal: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: solid ? Brand.graphite : Palette.card, borderWidth: solid ? 0 : 1, borderColor: '#DADDDE', opacity: disabled ? 0.45 : 1 }}>
      <HText weight="bold" size={13} color={solid ? Brand.white : Palette.textPrimary}>{label}</HText>
    </Pressable>
  );
}

function StepDot({ n, state }: { n: number; state: 'done' | 'current' | 'todo' }) {
  const active = state !== 'todo';
  return (
    <View style={{ width: 28, height: 28, borderRadius: 14, alignItems: 'center', justifyContent: 'center', borderWidth: 2, borderColor: active ? Brand.orange : '#C9CDCF' }}>
      <HText weight="bold" size={12} color={active ? Brand.orange : Palette.textSecondary}>{state === 'done' ? '✓' : String(n)}</HText>
    </View>
  );
}

function Step({ n, state, title, sub, first, children }: { n: number; state: 'done' | 'current' | 'todo'; title: string; sub: string; first?: boolean; children?: ReactNode }) {
  return (
    <View style={{ paddingVertical: 12, borderTopWidth: first ? 0 : 1, borderTopColor: '#EEF0F0', gap: 10 }}>
      <View style={{ flexDirection: 'row', gap: 12, alignItems: 'flex-start' }}>
        <StepDot n={n} state={state} />
        <View style={{ flex: 1, gap: 2 }}>
          <HText weight="bold" size={14}>{`${n} · ${title}`}</HText>
          <HText size={12} color={state === 'todo' ? Palette.textSecondary : ORANGE_SOFT_FG}>{sub}</HText>
        </View>
      </View>
      {children ? <View style={{ paddingStart: 40, gap: 8 }}>{children}</View> : null}
    </View>
  );
}

// ---------------------------------------------------------------- écran

export function LateTicketScreen(props: LateTicketProps) {
  const { rental, customer } = props;
  const { t, language } = useLanguage();
  const focused = useIsFocused();
  const query = useLateOverview(rental.id, true);
  const actions = useLateActions(rental.id);
  const nowMs = useNowTicker(focused, 30_000);
  const [menu, setMenu] = useState(false);
  const [asking, setAsking] = useState(false);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState<string | null>(null);
  const [collecting, setCollecting] = useState(false);
  const [busy, setBusy] = useState(false);
  const callPending = useRef(false);
  const o = query.data ?? null;

  // Au retour dans l'app après un appel : la petite question « Résultat de l'appel ? ».
  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active' && callPending.current) { callPending.current = false; setAsking(true); }
    });
    return () => sub.remove();
  }, []);

  const phone = customer?.telephone ?? null;
  const customerName = customer?.nomComplet ?? o?.customer.name ?? t('locations.tickets.unknownClient');
  const ladder = useMemo(() => ladderOf(o?.events ?? []), [o]);
  const feeText = useMemo(() => {
    const f = o ? feeSentence(o.mode, o.amounts) : null;
    if (!f) return '';
    return f.key === 'perDay' ? t('locations.late.message.feeDay', { daily: money(f.params.daily) }) : t('locations.late.message.feeHour', { perHour: money(f.params.perHour), daily: money(f.params.daily) });
  }, [o, t]);
  const messageText = useMemo(() => {
    if (!o) return '';
    const vars = { name: firstNameOf(customerName), vehicle: props.vehicleLabel, agency: props.agencyName, date: dayMonth(o.dueAt, language), fee: feeText };
    const custom = o.message?.[language === 'ar' ? 'ar' : 'fr'];
    return custom ? fillTemplate(custom, vars) : fillTemplate(t('locations.late.message.default', vars), vars);
  }, [o, customerName, props.vehicleLabel, props.agencyName, language, feeText, t]);
  const message = draft ?? messageText;

  const history = useMemo(() => (o ? lateHistory({
    events: o.events, dueAt: o.dueAt, departedAt: rental.dateDepartReel, km: props.departure.km,
    fuel: fuelWord(props.departure.fuelEighths, rental.carburantDepart), contractSignedAt: props.contractSignedAt, authors: props.authors,
  }) : []), [o, rental.dateDepartReel, rental.carburantDepart, props.departure.km, props.departure.fuelEighths, props.contractSignedAt, props.authors]);

  const fail = () => Alert.alert(t('common.appName'), t('locations.late.actionError'));
  const fuelLabel = (word: string) => (word ? t(`locations.late.fuel.${word}`) : '');

  function startCall() {
    if (!phone) return;
    callPending.current = true;
    void Linking.openURL(`tel:${phone}`);
    void noteReminderCall(rental.id).then(() => actions.refresh()).catch(() => undefined);
  }
  function answer(result: Exclude<CallResult, null>) {
    actions.callResult.mutate(result, { onSuccess: () => setAsking(false), onError: fail });
  }
  function sendWhatsapp() {
    if (!phone) return;
    void Linking.openURL(whatsappLink(phone, message));
    actions.messageSent.mutate(undefined, { onError: () => undefined });
  }
  async function makeNotice() {
    setBusy(true);
    try {
      const { url } = await issueNoticePdf({
        agencyId: rental.agencyId, rentalId: rental.id, rentalNumero: rental.numero, customerName, vehicleLabel: props.vehicleLabel, plate: props.plate,
        agencyName: props.agencyName, contractSignedAt: props.contractSignedAt, details: props.agencyDetails,
      });
      void actions.refresh();
      void Linking.openURL(url);
    } catch { Alert.alert(t('common.appName'), t('locations.late.ladder.noticeError')); }
    finally { setBusy(false); }
  }
  async function makeFile() {
    setBusy(true);
    try {
      const zip = await issueNonReturnZip({
        agencyId: rental.agencyId, rentalId: rental.id, rentalNumero: rental.numero, customerName, vehicleLabel: props.vehicleLabel, plate: props.plate,
        agencyName: props.agencyName, contractSignedAt: props.contractSignedAt, details: props.agencyDetails,
      }, history);
      void actions.refresh();
      void Linking.openURL(zip.url);
    } catch { Alert.alert(t('common.appName'), t('locations.late.ladder.fileError')); }
    finally { setBusy(false); }
  }
  function stepAction(step: 3 | 4) {
    const run = step === 3 ? () => void makeNotice() : () => void makeFile();
    const key = confirmKeyFor(step, ladder);
    if (!key) { run(); return; }
    Alert.alert(t('common.appName'), t(`locations.late.ladder.confirm.${key}`), [
      { text: t('locations.late.ladder.confirm.no'), style: 'cancel' },
      { text: t('locations.late.ladder.confirm.yes'), onPress: run },
    ]);
  }
  function toggleBlock(next: boolean) {
    if (!o) return;
    actions.block.mutate({ customerId: o.customer.id, blocked: next }, { onError: () => Alert.alert(t('common.appName'), t('locations.late.client.blockError')) });
  }
  const shareText = t('locations.fiche.shareMessage', { numero: rental.numero, customer: customerName, vehicle: props.vehicleLabel, from: dayMonth(rental.dateDebutPrevue, language), to: dayMonth(rental.dateFinPrevue, language) });
  const askDraft = t('locations.fiche.reportDraft', { numero: rental.numero, customer: customerName, vehicle: props.vehicleLabel });

  const header = (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 20, paddingTop: 8, paddingBottom: 6 }}>
      <Pressable onPress={props.onBack} accessibilityRole="button" accessibilityLabel={t('common.back')} style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: Palette.card, borderWidth: 1, borderColor: Palette.border, alignItems: 'center', justifyContent: 'center' }}>
        <Ionicons name={language === 'ar' ? 'chevron-forward' : 'chevron-back'} size={18} color={Palette.textPrimary} />
      </Pressable>
      <View style={{ flex: 1 }}>
        <MicroLabel color={Palette.textSecondary} size={11}>{t('locations.fiche.title')}</MicroLabel>
        <HText weight="bold" size={14} style={{ writingDirection: 'ltr' }}>{rental.numero}</HText>
      </View>
      <Pressable onPress={() => setMenu((v) => !v)} accessibilityRole="button" accessibilityLabel={t('locations.late.menuLabel')} accessibilityState={{ expanded: menu }} style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: Palette.card, borderWidth: 1, borderColor: Palette.border, alignItems: 'center', justifyContent: 'center' }}>
        <Ionicons name="ellipsis-horizontal" size={20} color={Palette.textPrimary} />
      </Pressable>
    </View>
  );

  if (!o) {
    return (
      <ThemedView className="flex-1">
        <SafeAreaView className="w-full flex-1" edges={['top', 'left', 'right']}>
          {header}
          <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12, paddingHorizontal: 32 }}>
            {query.isError ? (
              <>
                <HText size={14} color={Palette.textSecondary} style={{ textAlign: 'center' }}>{t('locations.late.loadError')}</HText>
                <SmallButton label={t('locations.late.retry')} onPress={() => void query.refetch()} flex={false} />
              </>
            ) : <ActivityIndicator color={Palette.primary} />}
          </View>
        </SafeAreaView>
      </ThemedView>
    );
  }

  const span = lateSpan(minutesLateNow(o.minutesLate, query.dataUpdatedAt || nowMs, nowMs));
  const unitWord = span.unit === 'day' ? t(span.value === 1 ? 'locations.late.unit.dayOne' : 'locations.late.unit.dayMany') : t(`locations.late.unit.${span.unit}`);
  const a = o.amounts;
  const word = fuelWord(props.departure.fuelEighths, rental.carburantDepart);
  const kmFuel = [props.departure.km !== null ? t('locations.late.info.km', { km: props.departure.km.toLocaleString('fr-FR') }) : null, word ? fuelLabel(word) : null].filter(Boolean).join(' · ') || t('locations.late.info.unknown');
  const callsText = ladder.calls.length === 0 ? t('locations.late.ladder.callNone') : t('locations.late.ladder.callSome', {
    count: ladder.calls.length,
    when: moroccoRelative(ladder.lastCall?.at ?? o.dueAt, nowMs, language, t('locations.late.ladder.today')),
    result: t(`locations.late.ladder.result.${ladder.lastCall?.result ?? 'launched'}`),
  });
  const last = ladder.lastCall;
  const questionOpen = asking || (!!last && last.result === null && nowMs - Date.parse(last.at) < 30 * 60_000);
  const masked = maskPhone(phone);
  const when = (iso: string | null) => (iso ? moroccoRelative(iso, nowMs, language, t('locations.late.ladder.today')) : '');
  const contractOk = !!props.contractSignedAt;

  return (
    <ThemedView className="flex-1">
      <SafeAreaView className="w-full flex-1" edges={['top', 'left', 'right']}>
        {header}
        {menu ? (
          <>
            <Pressable onPress={() => setMenu(false)} accessibilityRole="button" accessibilityLabel={t('common.back')} style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, zIndex: 4 }} />
            <View accessibilityRole="menu" style={{ position: 'absolute', end: 20, top: 64, zIndex: 5, width: 270, borderRadius: 18, backgroundColor: Palette.card, borderWidth: 1, borderColor: Palette.border, padding: 6 }}>
              <Pressable accessibilityRole="menuitem" onPress={() => { setMenu(false); void Linking.openURL(whatsappLink(null, shareText)); }} style={{ padding: 12, borderRadius: 12, gap: 2 }}>
                <HText weight="bold" size={14}>{t('locations.late.menuShare')}</HText>
                <HText size={12} color={Palette.textSecondary}>{t('locations.late.menuShareHint')}</HText>
              </Pressable>
              <Pressable accessibilityRole="menuitem" onPress={() => { setMenu(false); router.push({ pathname: '/chat/[id]', params: { id: 'nouveau', draft: askDraft } }); }} style={{ padding: 12, borderRadius: 12, gap: 2 }}>
                <HText weight="bold" size={14}>{t('locations.late.menuAsk')}</HText>
                <HText size={12} color={Palette.textSecondary}>{t('locations.late.menuAskHint')}</HText>
              </Pressable>
            </View>
          </>
        ) : null}

        <ScrollView contentContainerStyle={{ gap: 14, paddingHorizontal: 20, paddingTop: 12, paddingBottom: 48 }} keyboardShouldPersistTaps="handled">
          {/* ---------- le billet */}
          <View style={{ borderRadius: 26, backgroundColor: Brand.graphite, padding: 18, gap: 16 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
              <Halo>
                <View style={{ width: 46, height: 46, borderRadius: 23, backgroundColor: Brand.orange, alignItems: 'center', justifyContent: 'center' }}>
                  <HText weight="bold" size={20} color={Brand.white}>!</HText>
                </View>
              </Halo>
              <View style={{ flex: 1, gap: 2 }}>
                <MicroLabel color={Brand.orangeLight} size={10} track={0.14}>{t('locations.late.status')}</MicroLabel>
                <HText weight="bold" size={17} color={Brand.white}>{customerName}</HText>
              </View>
            </View>
            <View style={{ flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between', gap: 12 }}>
              <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 8, flexShrink: 1 }} accessible accessibilityLabel={`${span.value} ${unitWord} ${t('locations.late.overdueSince')}`}>
                <HText font="display" weight="bold" size={56} color={Brand.orangeLight} style={{ lineHeight: 58 }}>{String(span.value)}</HText>
                <View>
                  <HText font="display" weight="bold" size={20} color={Brand.white}>{unitWord}</HText>
                  <HText weight="semibold" size={13} color={MUTED_ON_DARK}>{t('locations.late.overdueSince')}</HText>
                </View>
              </View>
              <View style={{ alignItems: 'flex-end', gap: 2 }}>
                <HText size={12} color={MUTED_ON_DARK}>{t('locations.late.dueOn')}</HText>
                <HText weight="bold" size={14} color={Brand.white}>{dateTimeLocal(o.dueAt, language)}</HText>
              </View>
            </View>
            <Hero photoPath={props.vehiclePhotoPath} name={props.vehicleLabel} plate={props.plate} vehicleId={rental.vehicleId} canAddPhoto={props.canAddPhoto} />
            <Notches />
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <View style={{ flex: 1, gap: 3 }}>
                <MicroLabel color={MUTED_ON_DARK} size={10} track={0.12}>{t('locations.late.info.departure')}</MicroLabel>
                <HText weight="bold" size={13} color={Brand.white}>{`${dayMonth(rental.dateDebutPrevue, language)} · ${weekdayTime(rental.dateDebutPrevue, language).split(' · ')[1]}`}</HText>
              </View>
              <View style={{ flex: 1, gap: 3 }}>
                <MicroLabel color={MUTED_ON_DARK} size={10} track={0.12}>{t('locations.late.info.duration')}</MicroLabel>
                <HText weight="bold" size={13} color={Brand.white}>{t('locations.late.info.days', { count: rental.dureeJours ?? 1 })}</HText>
              </View>
              <View style={{ flex: 1, gap: 3 }}>
                <MicroLabel color={MUTED_ON_DARK} size={10} track={0.12}>{t('locations.late.info.atDeparture')}</MicroLabel>
                <HText weight="bold" size={13} color={Brand.white}>{kmFuel}</HText>
              </View>
            </View>
          </View>

          {/* ---------- ce que le retard coûte */}
          {a ? (
            <FicheCard gap={14}>
              <CardTitle right={<HText size={12} color={Palette.textSecondary}>{t('locations.late.cost.estimate')}</HText>}>{t('locations.late.cost.title')}</CardTitle>
              {o.mode === 'none' ? (
                <View style={{ borderRadius: 16, backgroundColor: GREY_SOFT_BG, padding: 12, gap: 3 }}>
                  <HText weight="semibold" size={12} color={Palette.textSecondary}>{t('locations.late.cost.dueTile')}</HText>
                  <HText font="display" weight="bold" size={22}>{money(a.balance)}</HText>
                  <HText size={11} color={Palette.textSecondary}>{t('locations.late.cost.currency')}</HText>
                </View>
              ) : (
                <View style={{ flexDirection: 'row', gap: 10 }}>
                  <View style={{ flex: 1, borderRadius: 16, backgroundColor: ORANGE_SOFT_BG, padding: 12, gap: 3 }}>
                    <HText weight="semibold" size={12} color="#6B3A1F">{t('locations.late.cost.feeTile')}</HText>
                    <HText font="display" weight="bold" size={22} color={ORANGE_SOFT_FG}>{money(a.fee)}</HText>
                    <HText size={11} color="#6B3A1F">{o.mode === 'hourly' ? t('locations.late.cost.perHour', { perHour: money(a.perHour), daily: money(a.daily) }) : t('locations.late.cost.perDay', { daily: money(a.daily) })}</HText>
                  </View>
                  <View style={{ flex: 1, borderRadius: 16, backgroundColor: GREY_SOFT_BG, padding: 12, gap: 3 }}>
                    <HText weight="semibold" size={12} color={Palette.textSecondary}>{t('locations.late.cost.totalTile')}</HText>
                    <HText font="display" weight="bold" size={22}>{money(a.totalDue)}</HText>
                    <HText size={11} color={Palette.textSecondary}>{t('locations.late.cost.totalSub', { balance: money(a.balance) })}</HText>
                  </View>
                </View>
              )}
              <View style={{ gap: 6 }}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 8 }}>
                  <HText size={12} color={Palette.textSecondary} style={{ flex: 1 }}>{t('locations.late.cost.rentalLine', { days: a.days, daily: money(a.daily) })}</HText>
                  <HText size={12} weight="bold">{(() => { const p = paymentLine(a); return p.kind === 'paid' ? t('locations.late.cost.paid') : p.kind === 'partial' ? t('locations.late.cost.partial', { amount: money(p.balance) }) : t('locations.late.cost.none', { amount: money(a.rentalTotal) }); })()}</HText>
                </View>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 8 }}>
                  <HText size={12} weight="semibold" style={{ flex: 1 }}>{a.deposit > 0 ? t('locations.late.cost.deposit', { amount: money(a.deposit) }) : t('locations.late.cost.noDeposit')}</HText>
                  {a.coverage !== null && a.deposit > 0 ? <HText size={12} weight="bold" color={ORANGE_SOFT_FG}>{t('locations.late.cost.covers', { percent: a.coverage })}</HText> : null}
                </View>
                {a.coverage !== null && a.deposit > 0 ? (
                  <View style={{ height: 8, borderRadius: 4, backgroundColor: '#EEF0F0', overflow: 'hidden', flexDirection: 'row' }}><View style={{ width: `${Math.min(100, a.coverage)}%`, backgroundColor: Brand.graphite, borderRadius: 4 }} /></View>
                ) : null}
                <HText size={12} color={Palette.textSecondary}>{o.mode === 'none' ? t('locations.late.cost.noteNone') : t('locations.late.cost.note', { mode: t(`locations.late.cost.mode.${o.mode}`) })}</HText>
              </View>
            </FicheCard>
          ) : o.feeRunning || o.depositInsufficient ? (
            <FicheCard gap={8}>
              <CardTitle>{t('locations.late.cost.title')}</CardTitle>
              {o.feeRunning ? <HText weight="semibold" size={14}>{t('locations.late.cost.running')}</HText> : null}
              {o.depositInsufficient ? <HText weight="semibold" size={14}>{t('locations.late.cost.depositShort')}</HText> : null}
            </FicheCard>
          ) : null}

          {/* ---------- que faire ? */}
          <View style={{ borderRadius: 24, backgroundColor: Palette.card, borderWidth: 1.5, borderColor: Brand.orange, padding: 18, gap: 4 }}>
            <MicroLabel color="#B5481A" size={11} track={0.14}>{t('locations.late.ladder.title')}</MicroLabel>
            <HText font="display" weight="bold" size={19} style={{ paddingBottom: 8 }}>{t('locations.late.ladder.heading')}</HText>

            <Step n={1} first state={ladder.states[0]} title={t('locations.late.ladder.s1')} sub={callsText}>
              <Pressable onPress={startCall} disabled={!phone} accessibilityRole="button" accessibilityState={{ disabled: !phone }} style={{ minHeight: 46, borderRadius: 14, backgroundColor: Brand.orange, alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 8, opacity: phone ? 1 : 0.45 }}>
                <Ionicons name="call-outline" size={16} color={Brand.white} />
                <HText weight="bold" size={14} color={Brand.white}>{masked ? t('locations.late.ladder.callButton', { phone: masked }) : t('locations.late.ladder.callButtonNoPhone')}</HText>
              </Pressable>
              {questionOpen ? (
                <View style={{ borderRadius: 14, backgroundColor: GREY_SOFT_BG, padding: 10, gap: 8 }}>
                  <HText weight="bold" size={12}>{t('locations.late.ladder.question')}</HText>
                  <View style={{ flexDirection: 'row', gap: 6 }}>
                    {(['joint', 'no_answer', 'voicemail'] as const).map((r) => (
                      <Pressable key={r} onPress={() => answer(r)} accessibilityRole="button" style={{ flex: 1, minHeight: 40, borderRadius: 11, borderWidth: 1, borderColor: '#DADDDE', backgroundColor: Palette.card, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 4 }}>
                        <HText weight="bold" size={12} style={{ textAlign: 'center' }}>{t(`locations.late.ladder.answer.${r}`)}</HText>
                      </Pressable>
                    ))}
                  </View>
                </View>
              ) : null}
            </Step>

            <Step n={2} state={ladder.states[1]} title={t('locations.late.ladder.s2')} sub={ladder.messageAt ? t('locations.late.ladder.msgSent', { when: when(ladder.messageAt) }) : t('locations.late.ladder.msgNotSent')}>
              <View style={{ borderTopStartRadius: 14, borderTopEndRadius: 14, borderBottomEndRadius: 14, borderBottomStartRadius: 4, backgroundColor: BUBBLE_BG, padding: 12 }}>
                {editing ? (
                  <TextInput value={message} onChangeText={setDraft} multiline accessibilityLabel={t('locations.late.ladder.messageA11y')} style={{ fontSize: 12, lineHeight: 18, color: BUBBLE_FG, minHeight: 90, padding: 0, textAlignVertical: 'top' }} />
                ) : (
                  <HText size={12} color={BUBBLE_FG} style={{ lineHeight: 18 }}>{message}</HText>
                )}
              </View>
              <View style={{ flexDirection: 'row', gap: 8 }}>
                <SmallButton solid label={t('locations.late.ladder.sendWhatsapp')} onPress={sendWhatsapp} disabled={!phone} />
                <SmallButton flex={false} label={t(editing ? 'locations.late.ladder.editDone' : 'locations.late.ladder.edit')} onPress={() => setEditing((v) => !v)} />
              </View>
            </Step>

            <Step n={3} state={ladder.states[2]} title={t('locations.late.ladder.s3')} sub={ladder.noticeAt ? t('locations.late.ladder.noticeDone', { when: when(ladder.noticeAt) }) : t('locations.late.ladder.noticeTodo')}>
              {props.isOwner && o.amounts ? <SmallButton label={t(ladder.noticeAt ? 'locations.late.ladder.prepareNoticeAgain' : 'locations.late.ladder.prepareNotice')} onPress={() => stepAction(3)} disabled={busy} /> : <HText size={12} color={Palette.textSecondary}>{t('locations.late.ladder.ownerOnly')}</HText>}
            </Step>

            <Step n={4} state={ladder.states[3]} title={t('locations.late.ladder.s4')} sub={ladder.fileAt ? t('locations.late.ladder.fileDone', { when: when(ladder.fileAt) }) : t('locations.late.ladder.fileTodo')}>
              {props.isOwner ? <SmallButton label={t('locations.late.ladder.prepareFile')} onPress={() => stepAction(4)} disabled={busy} /> : <HText size={12} color={Palette.textSecondary}>{t('locations.late.ladder.ownerOnly')}</HText>}
            </Step>

            <View style={{ height: 1, backgroundColor: '#EEF0F0', marginVertical: 8 }} />
            <HText weight="bold" size={12} color={Palette.textSecondary} style={{ paddingBottom: 4 }}>{t('locations.late.ladder.answered')}</HText>
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <Pressable onPress={props.onStartReturn} accessibilityRole="button" style={{ flex: 1, minHeight: 56, borderRadius: 15, backgroundColor: Brand.graphite, alignItems: 'center', justifyContent: 'center', gap: 1, paddingHorizontal: 6 }}>
                <HText weight="bold" size={13} color={Brand.white} style={{ textAlign: 'center' }}>{t('locations.late.ladder.returns')}</HText>
                <HText size={11} color={MUTED_ON_DARK} style={{ textAlign: 'center' }}>{t('locations.late.ladder.returnsHint')}</HText>
              </Pressable>
              <Pressable onPress={props.onExtend} accessibilityRole="button" style={{ flex: 1, minHeight: 56, borderRadius: 15, borderWidth: 1, borderColor: '#DADDDE', alignItems: 'center', justifyContent: 'center', gap: 1, paddingHorizontal: 6 }}>
                <HText weight="bold" size={13} style={{ textAlign: 'center' }}>{t('locations.late.ladder.keeps')}</HText>
                <HText size={11} color={Palette.textSecondary} style={{ textAlign: 'center' }}>{t('locations.late.ladder.keepsHint')}</HText>
              </Pressable>
            </View>
          </View>

          {/* ---------- ce que le retard bloque */}
          <FicheCard gap={10}>
            <CardTitle>{t('locations.late.blocks.title')}</CardTitle>
            {o.blocked.length === 0 ? <HText size={13} color={Palette.textSecondary}>{t('locations.late.blocks.none')}</HText> : o.blocked.map((b) => (
              <View key={b.id} style={{ gap: 10 }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
                  <View style={{ width: 40, height: 40, borderRadius: 13, backgroundColor: ORANGE_SOFT_BG, alignItems: 'center', justifyContent: 'center' }}>
                    <HText weight="bold" size={11} color={ORANGE_SOFT_FG} style={{ textAlign: 'center' }}>{dayMonthCaps(b.start, language).replace(' ', '\n')}</HText>
                  </View>
                  <View style={{ flex: 1, gap: 1 }}>
                    <HText weight="bold" size={14}>{t('locations.late.blocks.line', { name: b.customerName, from: dayMonth(b.start, language), to: dayMonth(b.end, language) })}</HText>
                    <HText size={12} color={Palette.textSecondary}>{t('locations.late.blocks.reservedOn', { vehicle: props.vehicleLabel })}</HText>
                  </View>
                </View>
                <SmallButton label={t('locations.late.blocks.propose', { name: firstNameOf(b.customerName) })} onPress={() => router.push({ pathname: '/locations/[id]', params: { id: b.id } })} />
              </View>
            ))}
          </FicheCard>

          {/* ---------- le client */}
          <FicheCard gap={12}>
            <CardTitle>{t('locations.late.client.title')}</CardTitle>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
              <View style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: '#F1F2F2', alignItems: 'center', justifyContent: 'center' }}>
                <HText weight="bold" size={14}>{initialsOf(customerName)}</HText>
              </View>
              <View style={{ flex: 1, gap: 1 }}>
                <HText weight="bold" size={15}>{customerName}</HText>
                <HText size={12} color={Palette.textSecondary}>
                  {[
                    o.customer.cinMasked ? t('locations.late.client.cin', { cin: o.customer.cinMasked }) : null,
                    t('locations.late.client.rentals', { count: o.customer.rentals }),
                    o.customer.previousLate > 0 ? t('locations.late.client.lateBefore', { count: o.customer.previousLate }) : t('locations.late.client.noLateBefore'),
                  ].filter(Boolean).join(' · ')}
                </HText>
              </View>
            </View>
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <SmallButton label={t('locations.late.client.card')} onPress={() => router.push({ pathname: '/clients/[id]', params: { id: o.customer.id } })} />
              {o.customer.address ? <SmallButton label={t('locations.late.client.address')} onPress={() => void Linking.openURL(`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(o.customer.address ?? '')}`)} /> : null}
            </View>
            {o.canBlock ? (
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, borderRadius: 14, backgroundColor: GREY_SOFT_BG, padding: 12 }}>
                <View style={{ flex: 1, gap: 1 }}>
                  <HText weight="bold" size={13}>{t('locations.late.client.blockTitle')}</HText>
                  <HText size={12} color={Palette.textSecondary}>{t('locations.late.client.blockHint')}</HText>
                </View>
                <Switch value={o.customer.blocked} onValueChange={toggleBlock} disabled={actions.block.isPending} trackColor={{ true: Brand.orange, false: '#C9CDCF' }} accessibilityLabel={t('locations.late.client.blockTitle')} />
              </View>
            ) : o.customer.blocked ? <HText weight="semibold" size={13}>{t('locations.late.client.blockedInfo')}</HText> : null}
          </FicheCard>

          {/* ---------- relances et historique */}
          <FicheCard gap={4}>
            <View style={{ paddingBottom: 10 }}><CardTitle right={<HText size={11} color={Palette.textSecondary}>{t('locations.late.history.tz')}</HText>}>{t('locations.late.history.title')}</CardTitle></View>
            {history.map((h, i) => {
              const title = t(`locations.late.history.${h.key}`, { ...h.params, result: h.params.result ? t(`locations.late.ladder.result.${h.params.result}`) : '', fuel: typeof h.params.fuel === 'string' && h.params.fuel ? fuelLabel(h.params.fuel) : '' });
              const stamp = h.endAt ? `${moroccoDateTime(h.at, language)} → ${moroccoTime(h.endAt)}` : moroccoDateTime(h.at, language);
              const by = h.by ? t('locations.late.history.by', { name: h.by }) : h.key === 'overdue' ? t('locations.late.history.auto') : null;
              return <HistoryRow key={h.id} title={title} detail={by ? `${stamp} · ${by}` : stamp} first={i === 0} last={i === history.length - 1} />;
            })}
          </FicheCard>

          {/* ---------- le dossier */}
          <FicheCard gap={4}>
            <CardTitle>{t('locations.late.file.title')}</CardTitle>
            {props.contract ? (
              <Pressable onPress={() => router.push(`/contrats/${props.contract?.id}` as never)} accessibilityRole="button" style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12 }}>
                <View style={{ width: 44, height: 44, borderRadius: 14, backgroundColor: '#F1F2F2', alignItems: 'center', justifyContent: 'center' }}><Ionicons name="document-text-outline" size={20} color={Palette.textPrimary} /></View>
                <View style={{ flex: 1, gap: 2 }}>
                  <HText weight="bold" size={15}>{t('locations.late.file.contract')}</HText>
                  <HText size={12} color={Palette.textSecondary}>{contractOk ? t('locations.late.file.contractSigned', { numero: props.contract.numero, date: dayMonth(props.contractSignedAt ?? '', language) }) : t('locations.late.file.contractToSign', { numero: props.contract.numero })}</HText>
                </View>
                {contractOk ? <View style={{ minHeight: 24, borderRadius: 12, backgroundColor: '#F1F2F2', paddingHorizontal: 9, justifyContent: 'center' }}><HText weight="bold" size={11}>{`✓ ${t('locations.late.file.signedPill')}`}</HText></View> : null}
                <Ionicons name={language === 'ar' ? 'chevron-back' : 'chevron-forward'} size={14} color="#9AA4A8" />
              </Pressable>
            ) : null}
            <View style={{ height: 1, backgroundColor: '#EEF0F0' }} />
            <Pressable onPress={() => router.push({ pathname: '/locations/[id]/inspection-depart', params: { id: rental.id } })} disabled={!props.departure.exists} accessibilityRole="button" style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12 }}>
              <View style={{ width: 44, height: 44, borderRadius: 14, backgroundColor: '#F1F2F2', alignItems: 'center', justifyContent: 'center' }}><Ionicons name="camera-outline" size={20} color={Palette.textPrimary} /></View>
              <View style={{ flex: 1, gap: 2 }}>
                <HText weight="bold" size={15}>{t('locations.late.file.state')}</HText>
                <HText size={12} color={Palette.textSecondary}>
                  {props.departure.exists
                    ? t('locations.late.file.stateSub', { count: props.departure.photos.length, damages: props.departure.damages === null ? '—' : props.departure.damages === 0 ? t('locations.late.file.noDamage') : t('locations.late.file.damages', { count: props.departure.damages }) })
                    : t('locations.late.file.stateNone')}
                </HText>
              </View>
              {props.departure.photos.length > 0 ? (
                <View style={{ flexDirection: 'row', width: 64, gap: 4 }}>{props.departure.photos.slice(0, 2).map((p) => <PhotoThumb key={p.id} path={p.url} />)}</View>
              ) : null}
              {props.departure.exists ? <Ionicons name={language === 'ar' ? 'chevron-back' : 'chevron-forward'} size={14} color="#9AA4A8" /> : null}
            </Pressable>
            <View style={{ height: 1, backgroundColor: '#EEF0F0' }} />
            <View style={{ gap: 10, paddingTop: 12, paddingBottom: 4 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
                <View style={{ width: 44, height: 44, borderRadius: 14, backgroundColor: a && a.balance > 0 ? ORANGE_SOFT_BG : '#F1F2F2', alignItems: 'center', justifyContent: 'center' }}><Ionicons name="card-outline" size={20} color={a && a.balance > 0 ? ORANGE_SOFT_FG : Palette.textPrimary} /></View>
                <View style={{ flex: 1, gap: 2 }}>
                  <HText weight="bold" size={15}>{t('locations.late.file.payment')}</HText>
                  {a ? (
                    <HText size={12} color={Palette.textSecondary}>{(() => { const p = paymentLine(a); return p.kind === 'paid' ? t('locations.late.file.paymentPaid', { days: a.days, daily: money(a.daily) }) : p.kind === 'partial' ? t('locations.late.file.paymentPartial', { days: a.days, daily: money(a.daily), paid: money(p.paid) }) : t('locations.late.file.paymentNone', { days: a.days, daily: money(a.daily) }); })()}</HText>
                  ) : null}
                </View>
                {a ? (
                  a.balance > 0 ? (
                    <View style={{ alignItems: 'flex-end' }}>
                      <HText font="display" weight="bold" size={17} color={ORANGE_SOFT_FG}>{money(a.balance)}</HText>
                      <HText weight="semibold" size={11} color={ORANGE_SOFT_FG}>{t('locations.late.file.dueRight')}</HText>
                    </View>
                  ) : <HText weight="bold" size={12}>{t('locations.late.file.paidPill')}</HText>
                ) : <HText weight="semibold" size={12} color={rental.statutPaiement === 'paye_integralement' ? Palette.textPrimary : ORANGE_SOFT_FG}>{rental.statutPaiement === 'paye_integralement' ? t('locations.late.file.paidPill') : t('locations.late.file.toPay')}</HText>}
              </View>
              <View style={{ flexDirection: 'row', gap: 8, paddingStart: 56 }}>
                {props.canCollect && ((a && a.balance > 0) || (!a && (rental.collectNow ?? 0) > 0)) ? (
                  <SmallButton solid label={t('locations.late.file.collect', { amount: money(a ? a.balance : rental.collectNow ?? 0) })} onPress={() => setCollecting((v) => !v)} />
                ) : null}
                <SmallButton flex={false} label={t('locations.late.file.detail')} onPress={() => router.push({ pathname: '/locations/[id]/documents', params: { id: rental.id } })} />
              </View>
              {collecting ? <AddPaymentForm agencyId={rental.agencyId} rentalId={rental.id} startExpanded suggestedAmount={a ? a.balance : rental.collectNow ?? 0} onRecorded={(p) => { setCollecting(false); props.onPaymentRecorded(p); void actions.refresh(); }} /> : null}
            </View>
          </FicheCard>
        </ScrollView>
      </SafeAreaView>
    </ThemedView>
  );
}
