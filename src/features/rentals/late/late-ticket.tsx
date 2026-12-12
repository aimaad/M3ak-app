import { Ionicons } from '@expo/vector-icons';
import { router, useIsFocused } from 'expo-router';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { ActivityIndicator, Alert, AppState, Image, Linking, Pressable, ScrollView, Switch, TextInput, View } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useReducedMotion, useSharedValue, withRepeat, withTiming } from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ThemedView } from '@/components/themed-view';
import { Brand, Palette } from '@/constants/theme';
import type { Customer } from '@/features/customers/types';
import { HText, MicroLabel } from '@/features/dashboard/home-ui';
import { AddPaymentForm } from '@/features/payments/add-payment-form';
import type { Payment } from '@/features/payments/types';
import { shareErrorKey } from '@/features/departure/share';
import { createDocumentLink } from '@/features/rentals/extension/api';
import { whatsappLink } from '@/features/rentals/booking/confirmation-message';
import { CompactPlate } from '@/features/rentals/booking/ui';
import type { HistoryAuthor } from '@/features/rentals/fiche/model';
import { noteReminderCall } from '@/features/rentals/tickets/api';
import { dayMonth, dayMonthCaps } from '@/features/rentals/tickets/format';
import { useNowTicker } from '@/features/rentals/tickets/hooks';
import type { Rental } from '@/features/rentals/types';
import { useSignedUrl } from '@/features/storage/hooks';
import { VEHICLE_PHOTOS_BUCKET } from '@/features/vehicles/api';
import { DEFAULT_VEHICLE_IMAGE } from '@/features/vehicles/vehicle-image';
import { useLanguage } from '@/i18n/use-language';

import { issueNonReturnZip } from './file-pdf';
import { useLateActions, useLateOverview, useRentalTeam } from './hooks';
import {
  confirmKeyFor, feeSentence, fillTemplate, firstNameOf, fuelWord, initialsOf, ladderOf, lateHistory, lateSpan, localDay, localShort, localTime,
  maskPhone, minutesLateNow, shortName, type CallResult,
} from './model';
import { HistorySheet } from './history-sheet';
import { issueNoticePdf } from './notice-pdf';
import { shareLocalFile, shareRemoteFile } from './share-file';

const ORANGE_SOFT_BG = '#FFF1EA';
const ORANGE_SOFT_FG = '#A8431A';
const GREY_SOFT_BG = '#F6F6F5';
const BUBBLE_BG = '#E8F6EE';
const BUBBLE_FG = '#1E3A2B';
const MUTED_ON_DARK = '#9AA4A8';
const SEPARATOR = '#EEF0F0';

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
  /** Propriétaire ou responsable : la ligne « Équipe » est affichée (le serveur ne donne les noms qu'à eux). */
  canSeeTeam: boolean;
  agencyDetails: Parameters<typeof issueNoticePdf>[0]['details'];
  contract: { id: string; numero: string } | null;
  contractSignedAt: string | null;
  /** Dernière mise en demeure déposée (n° d'ordre = 1 pour la première) : ouverture directe depuis le billet. */
  latestNotice: { id: string; n: number } | null;
  departure: { exists: boolean; km: number | null; fuelEighths: number | null };
  authors: HistoryAuthor[];
  onBack: () => void;
  onStartReturn: () => void;
  onExtend: () => void;
  onPaymentRecorded: (payment: Payment) => void;
};

const money = (n: number) => Math.round(n).toLocaleString('fr-FR');
const card = { borderRadius: 22, backgroundColor: Palette.card, borderWidth: 1, borderColor: Palette.border } as const;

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
    <View style={{ width: 40, height: 40 }} accessible={false} importantForAccessibility="no-hide-descendants">
      {reduce ? null : <Animated.View style={[{ position: 'absolute', left: 0, top: 0, width: 40, height: 40, borderRadius: 20, backgroundColor: Brand.orangeLight }, haloStyle]} />}
      {children}
    </View>
  );
}

function Hero({ photoPath, name, plate, vehicleId, canAddPhoto }: { photoPath: string | null; name: string; plate: string; vehicleId: string; canAddPhoto: boolean }) {
  const { t } = useLanguage();
  const { data: url } = useSignedUrl(VEHICLE_PHOTOS_BUCKET, photoPath ?? undefined);
  const [failed, setFailed] = useState<string | null>(null);
  const hasPhoto = !!photoPath && !!url && failed !== url;
  return (
    <View style={{ height: 140, borderRadius: 18, overflow: 'hidden', backgroundColor: Brand.graphite }} accessible accessibilityRole="image" accessibilityLabel={`${t('locations.late.photoA11y')} ${name}`}>
      <Image source={hasPhoto ? { uri: url } : DEFAULT_VEHICLE_IMAGE} resizeMode="cover" onError={() => url && setFailed(url)} style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, width: '100%', height: '100%' }} />
      <View pointerEvents="none" style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: 60, backgroundColor: 'rgba(20,24,25,0.6)' }} />
      {!hasPhoto && canAddPhoto ? (
        <Pressable onPress={() => router.push(`/flotte/${vehicleId}` as never)} accessibilityRole="button" accessibilityLabel={t('locations.wallet.photo.add')} hitSlop={8} style={{ position: 'absolute', end: 10, top: 10, minHeight: 32, borderRadius: 16, backgroundColor: 'rgba(255,255,255,0.18)', paddingHorizontal: 12, justifyContent: 'center' }}>
          <HText weight="semibold" size={11} color={Brand.white}>{t('locations.wallet.photo.add')}</HText>
        </Pressable>
      ) : null}
      <View style={{ position: 'absolute', start: 12, end: 12, bottom: 10, flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <HText weight="bold" size={14} color={Brand.white} numberOfLines={1} style={{ flexShrink: 1 }}>{name}</HText>
        <CompactPlate plate={plate} />
      </View>
    </View>
  );
}

function SmallButton({ label, onPress, disabled }: { label: string; onPress: () => void; disabled?: boolean }) {
  return (
    <Pressable onPress={onPress} disabled={disabled} accessibilityRole="button" accessibilityState={{ disabled: !!disabled }} style={{ minHeight: 44, minWidth: 44, borderRadius: 17, paddingHorizontal: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: Palette.card, borderWidth: 1, borderColor: '#DADDDE', opacity: disabled ? 0.45 : 1 }}>
      <HText weight="bold" size={12}>{label}</HText>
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

function Step({ n, state, title, sub, action, first, children }: { n: number; state: 'done' | 'current' | 'todo'; title: string; sub?: string; action?: ReactNode; first?: boolean; children?: ReactNode }) {
  return (
    <View style={{ paddingVertical: 12, borderTopWidth: first ? 0 : 1, borderTopColor: SEPARATOR }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <StepDot n={n} state={state} />
        <View style={{ flex: 1, gap: 1 }}>
          <HText weight="bold" size={14}>{title}</HText>
          {sub ? <HText size={12} color={state === 'todo' ? Palette.textSecondary : ORANGE_SOFT_FG}>{sub}</HText> : null}
        </View>
        {action}
      </View>
      {children ? <View style={{ paddingTop: 10, paddingStart: 40, gap: 8 }}>{children}</View> : null}
    </View>
  );
}

function Chevron() {
  const { language } = useLanguage();
  return <Ionicons name={language === 'ar' ? 'chevron-back' : 'chevron-forward'} size={14} color="#9AA4A8" />;
}

function IconTile({ name, tint }: { name: React.ComponentProps<typeof Ionicons>['name']; tint?: boolean }) {
  return (
    <View style={{ width: 40, height: 40, borderRadius: 13, backgroundColor: tint ? ORANGE_SOFT_BG : '#F1F2F2', alignItems: 'center', justifyContent: 'center' }}>
      <Ionicons name={name} size={18} color={tint ? ORANGE_SOFT_FG : Palette.textPrimary} />
    </View>
  );
}

function Row({ icon, tint, title, sub, subColor, onPress, right, last }: { icon: React.ComponentProps<typeof Ionicons>['name']; tint?: boolean; title: string; sub?: string; subColor?: string; onPress?: () => void; right?: ReactNode; last?: boolean }) {
  return (
    <Pressable onPress={onPress} disabled={!onPress} accessibilityRole={onPress ? 'button' : undefined} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 56, paddingVertical: 8, borderBottomWidth: last ? 0 : 1, borderBottomColor: SEPARATOR }}>
      <IconTile name={icon} tint={tint} />
      <View style={{ flex: 1, gap: 1 }}>
        <HText weight="bold" size={15}>{title}</HText>
        {sub ? <HText size={12} weight={subColor ? 'semibold' : 'regular'} color={subColor ?? Palette.textSecondary}>{sub}</HText> : null}
      </View>
      {right}
      {onPress && !right ? <Chevron /> : null}
    </Pressable>
  );
}

// ---------------------------------------------------------------- écran

export function LateTicketScreen(props: LateTicketProps) {
  const { rental, customer } = props;
  const { t, language } = useLanguage();
  const focused = useIsFocused();
  const query = useLateOverview(rental.id, true);
  const actions = useLateActions(rental.id);
  const team = useRentalTeam(rental.id).data ?? [];
  const nowMs = useNowTicker(focused, 30_000);
  const [menu, setMenu] = useState(false);
  const [asking, setAsking] = useState(false);
  const [showMessage, setShowMessage] = useState(false);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState<string | null>(null);
  const [collecting, setCollecting] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [teamOpen, setTeamOpen] = useState(false);
  const [busy, setBusy] = useState<'notice' | 'file' | null>(null);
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
  const fuelLabel = (word: string) => (word ? t(`locations.late.fuel.${word}`) : '');
  const word = fuelWord(props.departure.fuelEighths, rental.carburantDepart);

  const history = useMemo(() => (o ? lateHistory({
    events: o.events, dueAt: o.dueAt, departedAt: rental.dateDepartReel, km: props.departure.km,
    fuel: word, contractSignedAt: props.contractSignedAt, authors: props.authors,
  }) : []), [o, rental.dateDepartReel, word, props.departure.km, props.contractSignedAt, props.authors]);

  const todayLabel = t('locations.late.history.today');
  const when = (iso: string | null) => (iso ? localShort(iso, nowMs, language, todayLabel) : '');

  function startCall() {
    if (!phone) return;
    callPending.current = true;
    void Linking.openURL(`tel:${phone}`);
    void noteReminderCall(rental.id).then(() => actions.refresh()).catch(() => undefined);
  }
  function answer(result: Exclude<CallResult, null>) {
    actions.callResult.mutate(result, { onSuccess: () => setAsking(false), onError: () => Alert.alert(t('common.appName'), t('locations.late.actionError')) });
  }
  function sendWhatsapp() {
    if (!phone) return;
    void Linking.openURL(whatsappLink(phone, message));
    actions.messageSent.mutate(undefined, { onError: () => undefined });
  }
  const ctx = {
    agencyId: rental.agencyId, rentalId: rental.id, rentalNumero: rental.numero, customerName, vehicleLabel: props.vehicleLabel, plate: props.plate,
    agencyName: props.agencyName, contractSignedAt: props.contractSignedAt, details: props.agencyDetails,
  };
  async function makeNotice() {
    setBusy('notice');
    try {
      const { uri } = await issueNoticePdf(ctx);
      void actions.refresh();
      setBusy(null);
      await shareLocalFile(uri, 'application/pdf', 'com.adobe.pdf');
    } catch (cause) { void actions.refresh(); Alert.alert(t('common.appName'), t(shareErrorKey(cause))); }
    finally { setBusy(null); }
  }
  async function makeFile() {
    setBusy('file');
    try {
      const zip = await issueNonReturnZip(ctx, history);
      void actions.refresh();
      await shareRemoteFile(zip.url, zip.fileName, 'application/zip', 'public.zip-archive');
    } catch (cause) { void actions.refresh(); Alert.alert(t('common.appName'), t(shareErrorKey(cause))); }
    finally { setBusy(null); }
  }
  async function viewNotice() {
    if (!props.latestNotice) return;
    try { await shareRemoteFile((await createDocumentLink(props.latestNotice.id)).url, `mise-en-demeure-${props.latestNotice.n}.pdf`, 'application/pdf', 'com.adobe.pdf'); }
    catch (cause) { Alert.alert(t('common.appName'), t(shareErrorKey(cause))); }
  }
  function stepAction(step: 3 | 4) {
    const run = step === 3 ? () => void makeNotice() : () => void makeFile();
    const key = confirmKeyFor(step, ladder);
    // Sans contrat signé, la mise en demeure est possible mais moins solide : on prévient, sans bloquer.
    const warnContract = step === 3 && !props.contractSignedAt;
    const ask = () => {
      if (!key) { run(); return; }
      Alert.alert(t('common.appName'), t(`locations.late.ladder.confirm.${key}`), [
        { text: t('locations.late.ladder.confirm.no'), style: 'cancel' },
        { text: t('locations.late.ladder.confirm.yes'), onPress: run },
      ]);
    };
    if (!warnContract) { ask(); return; }
    Alert.alert(t('common.appName'), t('locations.late.ladder.confirm.noContract'), [
      { text: t('locations.late.ladder.confirm.no'), style: 'cancel' },
      { text: t('locations.late.ladder.confirm.yes'), onPress: ask },
    ]);
  }
  function toggleBlock(next: boolean) {
    if (!o) return;
    // Bloquer ou débloquer un client n'est pas anodin : on demande toujours de confirmer.
    const k = next ? 'block' : 'unblock';
    Alert.alert(t(`locations.late.client.${k}ConfirmTitle`, { name: o.customer.name }), t(`locations.late.client.${k}ConfirmBody`), [
      { text: t('locations.late.ladder.confirm.no'), style: 'cancel' },
      { text: t(`locations.late.client.${k}ConfirmYes`), onPress: () => doBlock(next) },
    ]);
  }
  function doBlock(next: boolean) {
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
      <HText weight="bold" size={14} style={{ flex: 1, writingDirection: 'ltr' }}>{rental.numero}</HText>
      <Pressable onPress={() => setHistoryOpen(true)} accessibilityRole="button" accessibilityLabel={t('locations.late.history.open')} style={{ height: 44, borderRadius: 22, paddingHorizontal: 14, backgroundColor: Palette.card, borderWidth: 1, borderColor: Palette.border, flexDirection: 'row', alignItems: 'center', gap: 6 }}>
        <Ionicons name="time-outline" size={18} color={Palette.textPrimary} />
        <HText weight="bold" size={12}>{t('locations.late.history.open')}</HText>
      </Pressable>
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
                <SmallButton label={t('locations.late.retry')} onPress={() => void query.refetch()} />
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
  const last = ladder.lastCall;
  const callsSub = ladder.calls.length === 0 ? t('locations.late.ladder.callNone') : t('locations.late.ladder.callSub', { count: ladder.calls.length, result: t(`locations.late.ladder.result.${last?.result ?? 'launched'}`) });
  const questionOpen = asking || (!!last && last.result === null && nowMs - Date.parse(last.at) < 30 * 60_000);
  const blocked = o.blocked[0] ?? null;
  const historyRows = history.map((h) => {
    const title = t(`locations.late.history.${h.key}`, { ...h.params, result: h.params.result ? t(`locations.late.ladder.result.${h.params.result}`) : '', fuel: typeof h.params.fuel === 'string' && h.params.fuel ? fuelLabel(h.params.fuel) : '' });
    const stamp = h.endAt ? `${localShort(h.at, nowMs, language, todayLabel)} → ${localTime(h.endAt)}` : localShort(h.at, nowMs, language, todayLabel);
    const by = h.by ? t('locations.late.history.by', { name: h.by }) : h.key === 'overdue' ? t('locations.late.history.auto') : null;
    return { id: h.id, title, detail: by ? `${stamp} · ${by}` : stamp };
  });
  const createdBy = team.find((e) => e.action === 'rental_created')?.firstName ?? null;
  const handedBy = team.find((e) => e.action === 'rental_started')?.firstName ?? null;
  const teamSub = createdBy && handedBy ? t('locations.late.file.teamSub', { by: createdBy, to: handedBy }) : createdBy ? t('locations.late.file.teamBy', { by: createdBy }) : handedBy ? t('locations.late.file.teamTo', { to: handedBy }) : undefined;
  const departDetails = [props.departure.km !== null ? t('locations.late.file.km', { km: props.departure.km.toLocaleString('fr-FR') }) : null, word ? fuelLabel(word) : null].filter(Boolean).join(' · ');
  const departSub = props.departure.exists ? [rental.dateDepartReel ? localDay(rental.dateDepartReel, language) : null, departDetails || null].filter(Boolean).join(' · ') : t('locations.late.file.stateNone');
  const collectAmount = a ? a.balance : rental.collectNow ?? 0;
  const canCollectNow = props.canCollect && collectAmount > 0;
  const paidOnly = !a && rental.statutPaiement === 'paye_integralement';
  const rentalSub = a ? (a.balance > 0 ? t('locations.late.file.dueSub', { amount: money(a.balance) }) : t('locations.late.file.paidPill')) : paidOnly ? t('locations.late.file.paidPill') : t('locations.late.file.toPay');
  const rentalDue = a ? a.balance > 0 : !paidOnly;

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
          <View style={{ borderRadius: 26, backgroundColor: Brand.graphite, padding: 18, gap: 14 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
              <Halo>
                <View style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: Brand.orange, alignItems: 'center', justifyContent: 'center' }}>
                  <HText weight="bold" size={18} color={Brand.white}>!</HText>
                </View>
              </Halo>
              <HText weight="bold" size={17} color={Brand.white} style={{ flex: 1 }}>{customerName}</HText>
            </View>
            <View style={{ flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between', gap: 12 }}>
              <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 8, flexShrink: 1 }} accessible accessibilityLabel={`${span.value} ${unitWord} ${t('locations.late.overdueSince')}`}>
                <HText font="display" weight="bold" size={56} color={Brand.orangeLight} style={{ lineHeight: 58 }}>{String(span.value)}</HText>
                <View>
                  <HText font="display" weight="bold" size={18} color={Brand.white}>{unitWord}</HText>
                  <HText font="display" weight="bold" size={18} color={Brand.white}>{t('locations.late.overdueSince')}</HText>
                </View>
              </View>
              <View style={{ alignItems: 'flex-end', gap: 2 }}>
                <HText size={12} color={MUTED_ON_DARK}>{t('locations.late.dueShort')}</HText>
                <HText weight="bold" size={14} color={Brand.white}>{`${localDay(o.dueAt, language)} · ${localTime(o.dueAt)}`}</HText>
              </View>
            </View>
            <Hero photoPath={props.vehiclePhotoPath} name={props.vehicleLabel} plate={props.plate} vehicleId={rental.vehicleId} canAddPhoto={props.canAddPhoto} />
          </View>

          {/* ---------- ce que le retard coûte */}
          {a ? (
            <View style={{ ...card, padding: 16, gap: 12 }}>
              <View style={{ flexDirection: 'row', gap: 10 }}>
                {o.mode !== 'none' ? (
                  <View style={{ flex: 1, borderRadius: 16, backgroundColor: ORANGE_SOFT_BG, padding: 12, gap: 2 }}>
                    <HText weight="semibold" size={12} color="#6B3A1F">{t('locations.late.cost.feeTile')}</HText>
                    <HText font="display" weight="bold" size={22} color={ORANGE_SOFT_FG}>{money(a.fee)}</HText>
                    <HText size={11} color="#6B3A1F">{o.mode === 'hourly' ? t('locations.late.cost.perHour', { perHour: money(a.perHour), daily: money(a.daily) }) : t('locations.late.cost.perDay', { daily: money(a.daily) })}</HText>
                  </View>
                ) : null}
                <View style={{ flex: 1, borderRadius: 16, backgroundColor: GREY_SOFT_BG, padding: 12, gap: 2 }}>
                  <HText weight="semibold" size={12} color={Palette.textSecondary}>{o.mode === 'none' ? t('locations.late.cost.dueTile') : t('locations.late.cost.totalTile')}</HText>
                  <HText font="display" weight="bold" size={22}>{money(o.mode === 'none' ? a.balance : a.totalDue)}</HText>
                  <HText size={11} color={Palette.textSecondary}>{o.mode === 'none' ? t('locations.late.cost.dueSub') : t('locations.late.cost.totalSub', { balance: money(a.balance) })}</HText>
                </View>
              </View>
              {a.deposit > 0 && a.coverage !== null ? (
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                  <HText weight="semibold" size={12}>{t('locations.late.cost.caution', { amount: money(a.deposit) })}</HText>
                  <View style={{ flex: 1, height: 6, borderRadius: 3, backgroundColor: SEPARATOR, overflow: 'hidden', flexDirection: 'row' }}><View style={{ width: `${Math.min(100, a.coverage)}%`, backgroundColor: Brand.graphite }} /></View>
                  <HText weight="semibold" size={12} color={ORANGE_SOFT_FG}>{t('locations.late.cost.covers', { percent: a.coverage })}</HText>
                </View>
              ) : null}
            </View>
          ) : o.feeRunning || o.depositInsufficient ? (
            <View style={{ ...card, padding: 16, gap: 6 }}>
              {o.feeRunning ? <HText weight="semibold" size={14}>{t('locations.late.cost.running')}</HText> : null}
              {o.depositInsufficient ? <HText weight="semibold" size={14}>{t('locations.late.cost.depositShort')}</HText> : null}
            </View>
          ) : null}

          {/* ---------- le client (avant « Que faire ? » : on sait à qui on a affaire avant d'agir) */}
          <View style={{ borderRadius: 26, overflow: 'hidden', backgroundColor: Palette.card, borderWidth: 1, borderColor: Palette.border }}>
            <View style={{ backgroundColor: Brand.graphite, padding: 18, gap: 16 }}>
              <MicroLabel color="#9AA4A8" size={11} track={0.14}>{t('locations.late.client.title')}</MicroLabel>
              <Pressable onPress={() => router.push({ pathname: '/clients/[id]', params: { id: o.customer.id } })} accessibilityRole="button" accessibilityLabel={`${customerName}, ${t('locations.late.client.profile')}`} style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
                <View style={{ width: 64, height: 64, borderRadius: 32, borderWidth: 2.5, borderColor: Brand.orange, backgroundColor: '#2D3437', alignItems: 'center', justifyContent: 'center' }}>
                  <HText font="display" weight="bold" size={22} color={Brand.white}>{initialsOf(customerName)}</HText>
                </View>
                <View style={{ flex: 1, gap: 8 }}>
                  <HText font="display" weight="bold" size={20} color={Brand.white}>{customerName}</HText>
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                    <View style={{ minHeight: 26, borderRadius: 13, paddingHorizontal: 10, justifyContent: 'center', backgroundColor: 'rgba(255,255,255,0.12)' }}>
                      <HText weight="semibold" size={11} color={Brand.white}>{t('locations.late.client.rentals', { count: o.customer.rentals })}</HText>
                    </View>
                    <View style={{ minHeight: 26, borderRadius: 13, paddingHorizontal: 10, justifyContent: 'center', backgroundColor: o.customer.previousLate > 0 ? Brand.orange : 'rgba(255,255,255,0.12)' }}>
                      <HText weight="semibold" size={11} color={Brand.white}>{o.customer.previousLate > 0 ? t('locations.late.client.lateBefore', { count: o.customer.previousLate }) : t('locations.late.client.noLateBefore')}</HText>
                    </View>
                  </View>
                </View>
              </Pressable>
              <View style={{ flexDirection: 'row', gap: 10 }}>
                <Pressable onPress={() => router.push({ pathname: '/clients/[id]', params: { id: o.customer.id } })} accessibilityRole="button" style={{ flex: 1, minHeight: 48, borderRadius: 16, backgroundColor: Brand.white, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, paddingHorizontal: 8 }}>
                  <Ionicons name="id-card-outline" size={18} color={Brand.graphite} />
                  <HText weight="bold" size={13} color={Brand.graphite} style={{ flexShrink: 1, textAlign: 'center' }}>{t('locations.late.client.docs')}</HText>
                </Pressable>
                <Pressable onPress={() => router.push({ pathname: '/clients/[id]', params: { id: o.customer.id } })} accessibilityRole="button" style={{ flex: 1, minHeight: 48, borderRadius: 16, borderWidth: 1, borderColor: 'rgba(255,255,255,0.28)', flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, paddingHorizontal: 8 }}>
                  <Ionicons name="person-outline" size={17} color={Brand.white} />
                  <HText weight="bold" size={13} color={Brand.white} style={{ flexShrink: 1, textAlign: 'center' }}>{t('locations.late.client.profileButton')}</HText>
                </Pressable>
              </View>
            </View>
            {o.canBlock ? (
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 64, paddingHorizontal: 16, paddingVertical: 10 }}>
                <IconTile name="ban-outline" tint={o.customer.blocked} />
                <View style={{ flex: 1, gap: 1 }}>
                  <HText weight="bold" size={15}>{t('locations.late.client.blockTitle')}</HText>
                  <HText size={12} weight={o.customer.blocked ? 'semibold' : 'regular'} color={o.customer.blocked ? ORANGE_SOFT_FG : Palette.textSecondary}>{t(o.customer.blocked ? 'locations.late.client.blockedInfo' : 'locations.late.client.blockHint')}</HText>
                </View>
                <Switch value={o.customer.blocked} onValueChange={toggleBlock} disabled={actions.block.isPending} trackColor={{ true: Brand.orange, false: '#C9CDCF' }} accessibilityLabel={t('locations.late.client.blockTitle')} />
              </View>
            ) : o.customer.blocked ? (
              <View style={{ minHeight: 48, justifyContent: 'center', paddingHorizontal: 16 }}><HText weight="semibold" size={13} color={ORANGE_SOFT_FG}>{t('locations.late.client.blockedInfo')}</HText></View>
            ) : null}
          </View>

          {/* ---------- que faire ? */}
          <View style={{ borderRadius: 24, backgroundColor: Palette.card, borderWidth: 1.5, borderColor: Brand.orange, padding: 16 }}>
            <MicroLabel color="#B5481A" size={11} track={0.14}>{t('locations.late.ladder.title')}</MicroLabel>

            <Step n={1} first state={ladder.states[0]} title={t('locations.late.ladder.s1')} sub={callsSub}>
              <Pressable onPress={startCall} disabled={!phone} accessibilityRole="button" accessibilityLabel={maskPhone(phone) ? `${t('locations.late.ladder.callButton')} ${maskPhone(phone)}` : undefined} accessibilityState={{ disabled: !phone }} style={{ minHeight: 44, borderRadius: 14, backgroundColor: Brand.orange, alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 8, opacity: phone ? 1 : 0.45 }}>
                <Ionicons name="call-outline" size={16} color={Brand.white} />
                <HText weight="bold" size={14} color={Brand.white}>{phone ? t('locations.late.ladder.callButton') : t('locations.late.ladder.callButtonNoPhone')}</HText>
              </Pressable>
              {questionOpen ? (
                <View style={{ borderRadius: 14, backgroundColor: GREY_SOFT_BG, padding: 10, gap: 8 }}>
                  <HText weight="bold" size={12}>{t('locations.late.ladder.question')}</HText>
                  <View style={{ flexDirection: 'row', gap: 6 }}>
                    {(['joint', 'no_answer', 'voicemail'] as const).map((r) => (
                      <Pressable key={r} onPress={() => answer(r)} accessibilityRole="button" style={{ flex: 1, minHeight: 44, borderRadius: 12, borderWidth: 1, borderColor: '#DADDDE', backgroundColor: Palette.card, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 4 }}>
                        <HText weight="bold" size={12} style={{ textAlign: 'center' }}>{t(`locations.late.ladder.answer.${r}`)}</HText>
                      </Pressable>
                    ))}
                  </View>
                </View>
              ) : null}
            </Step>

            <Step n={2} state={ladder.states[1]} title={t('locations.late.ladder.s2')} sub={ladder.messageAt ? t('locations.late.ladder.msgSent', { when: when(ladder.messageAt) }) : t('locations.late.ladder.msgNotSent')}
              action={<SmallButton label={t(showMessage ? 'locations.late.ladder.hide' : 'locations.late.ladder.show')} onPress={() => setShowMessage((v) => !v)} />}>
              {showMessage ? (
                <>
                  <View style={{ borderTopStartRadius: 14, borderTopEndRadius: 14, borderBottomEndRadius: 14, borderBottomStartRadius: 4, backgroundColor: BUBBLE_BG, padding: 12 }}>
                    {editing ? (
                      <TextInput value={message} onChangeText={setDraft} multiline accessibilityLabel={t('locations.late.ladder.messageA11y')} style={{ fontSize: 12, lineHeight: 18, color: BUBBLE_FG, minHeight: 90, padding: 0, textAlignVertical: 'top' }} />
                    ) : (
                      <HText size={12} color={BUBBLE_FG} style={{ lineHeight: 18 }}>{message}</HText>
                    )}
                  </View>
                  <View style={{ flexDirection: 'row', gap: 8 }}>
                    <Pressable onPress={sendWhatsapp} disabled={!phone} accessibilityRole="button" style={{ flex: 1, minHeight: 44, borderRadius: 12, backgroundColor: Brand.graphite, alignItems: 'center', justifyContent: 'center', opacity: phone ? 1 : 0.45 }}>
                      <HText weight="bold" size={13} color={Brand.white}>{t('locations.late.ladder.sendWhatsapp')}</HText>
                    </Pressable>
                    <SmallButton label={t(editing ? 'locations.late.ladder.editDone' : 'locations.late.ladder.edit')} onPress={() => setEditing((v) => !v)} />
                  </View>
                </>
              ) : null}
            </Step>

            <Step n={3} state={ladder.states[2]} title={t('locations.late.ladder.s3')} sub={ladder.noticeAt ? `${props.latestNotice ? t('locations.late.ladder.noticeNumber', { n: props.latestNotice.n }) + ' · ' : ''}${t('locations.late.ladder.noticeDone', { when: when(ladder.noticeAt) })}` : undefined}
              action={props.isOwner && a ? (
                <View style={{ flexDirection: 'row', gap: 6 }}>
                  {props.latestNotice ? <SmallButton label={t('locations.late.ladder.show')} onPress={() => void viewNotice()} disabled={busy !== null} /> : null}
                  <SmallButton label={t(ladder.noticeAt ? 'locations.late.ladder.prepareAgain' : 'locations.late.ladder.prepare')} onPress={() => stepAction(3)} disabled={busy !== null} />
                </View>
              ) : <HText size={11} color={Palette.textSecondary}>{t('locations.late.ladder.ownerOnly')}</HText>} />

            <Step n={4} state={ladder.states[3]} title={t('locations.late.ladder.s4')} sub={ladder.fileAt ? t('locations.late.ladder.fileDone', { when: when(ladder.fileAt) }) : undefined}
              action={props.isOwner ? <SmallButton label={t(ladder.fileAt ? 'locations.late.ladder.prepareAgain' : 'locations.late.ladder.prepare')} onPress={() => stepAction(4)} disabled={busy !== null} /> : <HText size={11} color={Palette.textSecondary}>{t('locations.late.ladder.ownerOnly')}</HText>} />

            <View style={{ flexDirection: 'row', gap: 8, paddingTop: 12, borderTopWidth: 1, borderTopColor: SEPARATOR }}>
              <Pressable onPress={props.onStartReturn} accessibilityRole="button" style={{ flex: 1, minHeight: 48, borderRadius: 15, backgroundColor: Brand.graphite, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 6 }}>
                <HText weight="bold" size={13} color={Brand.white} style={{ textAlign: 'center' }}>{t('locations.late.ladder.returns')}</HText>
              </Pressable>
              <Pressable onPress={props.onExtend} accessibilityRole="button" style={{ flex: 1, minHeight: 48, borderRadius: 15, borderWidth: 1, borderColor: '#DADDDE', alignItems: 'center', justifyContent: 'center', paddingHorizontal: 6 }}>
                <HText weight="bold" size={13} style={{ textAlign: 'center' }}>{t('locations.late.ladder.keeps')}</HText>
              </Pressable>
            </View>
          </View>

          {/* ---------- réservation bloquée (une seule ligne ; rien s'il n'y en a pas) */}
          {blocked ? (
            <Pressable onPress={() => router.push({ pathname: '/locations/[id]', params: { id: blocked.id } })} accessibilityRole="button" style={{ ...card, paddingHorizontal: 16, paddingVertical: 14, flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 56 }}>
              <View style={{ width: 40, height: 40, borderRadius: 13, backgroundColor: ORANGE_SOFT_BG, alignItems: 'center', justifyContent: 'center' }}>
                <HText weight="bold" size={11} color={ORANGE_SOFT_FG} style={{ textAlign: 'center' }}>{dayMonthCaps(blocked.start, language).replace(' ', '\n')}</HText>
              </View>
              <View style={{ flex: 1, gap: 1 }}>
                <HText weight="bold" size={14}>{t('locations.late.blocks.title', { name: shortName(blocked.customerName) })}</HText>
                <HText size={12} color={Palette.textSecondary}>{t('locations.late.blocks.sub')}</HText>
              </View>
              <Chevron />
            </Pressable>
          ) : null}

          {/* ---------- le dossier : des lignes qu'on touche */}
          <View style={{ ...card, paddingHorizontal: 16, paddingVertical: 6 }}>
            {props.contract ? (
              <Row icon="document-text-outline" title={t('locations.late.file.contract')} onPress={() => router.push(`/contrats/${props.contract?.id}` as never)}
                right={(
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                    {props.contractSignedAt ? <View style={{ minHeight: 24, borderRadius: 12, backgroundColor: '#F1F2F2', paddingHorizontal: 9, justifyContent: 'center' }}><HText weight="bold" size={11}>{`✓ ${t('locations.late.file.signedPill')}`}</HText></View> : null}
                    <Chevron />
                  </View>
                )} />
            ) : <Row icon="document-text-outline" title={t('locations.late.file.contract')} sub={t('locations.late.file.noContract')} />}
            <Row icon="camera-outline" title={t('locations.late.file.state')} sub={departSub} onPress={props.departure.exists ? () => router.push({ pathname: '/locations/[id]/inspection-analyse', params: { id: rental.id, type: 'depart' } }) : undefined} />
            {props.canSeeTeam ? (
              <>
                <Row icon="people-outline" title={t('locations.late.file.team')} sub={teamSub ?? t('locations.late.file.teamNone')} onPress={team.length > 0 ? () => setTeamOpen((v) => !v) : undefined}
                  right={team.length > 0 ? (
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                      <View style={{ flexDirection: 'row' }}>
                        {[createdBy, handedBy].filter((n): n is string => !!n).map((n, i) => (
                          <View key={`${n}-${i}`} style={{ width: 26, height: 26, borderRadius: 13, backgroundColor: i === 0 ? Brand.graphite : Brand.orange, borderWidth: 2, borderColor: Palette.card, marginStart: i ? -8 : 0, alignItems: 'center', justifyContent: 'center' }}>
                            <HText weight="bold" size={10} color={Brand.white}>{n.charAt(0).toLocaleUpperCase()}</HText>
                          </View>
                        ))}
                      </View>
                      <Chevron />
                    </View>
                  ) : undefined} />
                {teamOpen && team.length > 0 ? (
                  <View style={{ paddingStart: 52, paddingBottom: 10, gap: 6, borderBottomWidth: 1, borderBottomColor: SEPARATOR }}>
                    {team.map((e, i) => (
                      <View key={`${e.action}-${i}`} style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 8 }}>
                        <HText size={12} weight="semibold" style={{ flexShrink: 1 }}>{`${t(`locations.late.file.teamEvent.${e.action}`)}${e.firstName ? ` · ${e.firstName}` : ''}`}</HText>
                        <HText size={12} color={Palette.textSecondary}>{localShort(e.at, nowMs, language, todayLabel)}</HText>
                      </View>
                    ))}
                  </View>
                ) : null}
              </>
            ) : null}
            <Row icon="folder-open-outline" title={t('locations.late.file.documents')} sub={t('locations.late.file.documentsSub')} onPress={() => router.push({ pathname: '/locations/[id]/documents', params: { id: rental.id } })} />
            <Row icon="card-outline" tint={rentalDue} last title={t('locations.late.file.rental')} sub={rentalSub} subColor={rentalDue ? ORANGE_SOFT_FG : undefined}
              onPress={() => router.push({ pathname: '/locations/[id]/documents', params: { id: rental.id } })}
              right={canCollectNow ? (
                <Pressable onPress={() => setCollecting((v) => !v)} accessibilityRole="button" accessibilityLabel={t('locations.late.file.collect')} style={{ minHeight: 44, borderRadius: 12, backgroundColor: Brand.graphite, paddingHorizontal: 14, alignItems: 'center', justifyContent: 'center' }}>
                  <HText weight="bold" size={13} color={Brand.white}>{t('locations.late.file.collect')}</HText>
                </Pressable>
              ) : undefined} />
            {collecting && canCollectNow ? <AddPaymentForm agencyId={rental.agencyId} rentalId={rental.id} startExpanded suggestedAmount={collectAmount} onRecorded={(p) => { setCollecting(false); props.onPaymentRecorded(p); void actions.refresh(); }} /> : null}
          </View>
        </ScrollView>
      </SafeAreaView>
      <HistorySheet visible={historyOpen} onClose={() => setHistoryOpen(false)} rows={historyRows} />
      {busy ? (
        // Pendant la fabrication d'un document : un bandeau discret montre que le téléphone travaille, sans bloquer la navigation.
        <View pointerEvents="none" accessibilityRole="progressbar" accessibilityLiveRegion="polite" style={{ position: 'absolute', left: 16, right: 16, bottom: 24, zIndex: 20, flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: Brand.graphite, borderRadius: 18, paddingVertical: 14, paddingHorizontal: 16 }}>
          <ActivityIndicator color="#FFFFFF" />
          <View style={{ flex: 1, gap: 2 }}>
            <HText weight="bold" size={13} color="#FFFFFF">{t(busy === 'notice' ? 'locations.late.ladder.workingNotice' : 'locations.late.ladder.workingFile')}</HText>
            <HText size={11} color="#C9CDCF">{t('locations.late.ladder.workingHint')}</HText>
          </View>
        </View>
      ) : null}
    </ThemedView>
  );
}
