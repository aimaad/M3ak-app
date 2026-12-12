import { Ionicons } from '@expo/vector-icons';
import { router, useIsFocused } from 'expo-router';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { ActivityIndicator, Alert, AppState, Linking, Pressable, ScrollView, Switch, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ThemedView } from '@/components/themed-view';
import { Brand, Palette } from '@/constants/theme';
import type { Customer } from '@/features/customers/types';
import { HText } from '@/features/dashboard/home-ui';
import { AddPaymentForm } from '@/features/payments/add-payment-form';
import type { Payment } from '@/features/payments/types';
import { shareErrorKey } from '@/features/departure/share';
import { createDocumentLink } from '@/features/rentals/extension/api';
import { whatsappLink } from '@/features/rentals/booking/confirmation-message';
import type { HistoryAuthor } from '@/features/rentals/fiche/model';
import { noteReminderCall } from '@/features/rentals/tickets/api';
import { dayMonth, dayMonthCaps } from '@/features/rentals/tickets/format';
import { useNowTicker } from '@/features/rentals/tickets/hooks';
import type { Rental } from '@/features/rentals/types';
import { useLanguage } from '@/i18n/use-language';

import { issueNonReturnZip } from './file-pdf';
import { useLateActions, useLateOverview, useRentalTeam } from './hooks';
import {
  confirmKeyFor, feeSentence, fillTemplate, firstNameOf, fuelWord, initialsOf, ladderOf, lateHistory, lateSpan, localDay, localShort, localTime,
  maskPhone, minutesLateNow, shortName, type CallResult,
} from './model';
import { HistorySheet } from './history-sheet';
import { DossierTile, GradientAvatar, GradientRingButton, PulseDot, Shine, TicketCard } from './late-ui';
import { issueNoticePdf } from './notice-pdf';
import { shareLocalFile, shareRemoteFile } from './share-file';

const ORANGE_SOFT_BG = '#FFF1EA';
const ORANGE_SOFT_FG = '#A8431A';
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


function SmallButton({ label, onPress, disabled, icon }: { label: string; onPress: () => void; disabled?: boolean; icon?: React.ComponentProps<typeof Ionicons>['name'] }) {
  return (
    <Pressable onPress={onPress} disabled={disabled} accessibilityRole="button" accessibilityLabel={icon ? label : undefined} accessibilityState={{ disabled: !!disabled }}
      style={{ height: 36, minWidth: 36, borderRadius: 18, paddingHorizontal: icon ? 0 : 14, alignItems: 'center', justifyContent: 'center', backgroundColor: '#F4F4F3', opacity: disabled ? 0.45 : 1 }}>
      {icon ? <Ionicons name={icon} size={16} color={Brand.graphite} /> : <HText weight="bold" size={12}>{label}</HText>}
    </Pressable>
  );
}

function StepDot({ n, state }: { n: number; state: 'done' | 'current' | 'todo' }) {
  const done = state === 'done';
  const active = state !== 'todo';
  return (
    <View style={{ width: 36, height: 36, borderRadius: 18, backgroundColor: Palette.card, alignItems: 'center', justifyContent: 'center' }}>
      <View style={{ width: 28, height: 28, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: done ? '#CA531D' : Palette.card, borderWidth: done ? 0 : 2, borderColor: active ? '#CA531D' : '#C9CDCF' }}>
        {done ? <Ionicons name="checkmark" size={15} color={Brand.white} /> : <HText weight="bold" size={12} color={active ? '#CA531D' : Palette.textSecondary}>{String(n)}</HText>}
      </View>
    </View>
  );
}

function Step({ n, state, title, sub, action, first, children }: { n: number; state: 'done' | 'current' | 'todo'; title: string; sub?: string; action?: ReactNode; first?: boolean; children?: ReactNode }) {
  return (
    <View style={{ paddingVertical: 12, borderTopWidth: first ? 0 : 1, borderTopColor: SEPARATOR }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        <StepDot n={n} state={state} />
        <View style={{ flex: 1, gap: 2 }}>
          <HText weight="bold" size={15}>{title}</HText>
          {sub ? <HText size={12} weight="semibold" color={state === 'todo' ? Palette.textSecondary : ORANGE_SOFT_FG}>{sub}</HText> : null}
        </View>
        {action}
      </View>
      {children ? <View style={{ paddingTop: 10, paddingStart: 46, gap: 8 }}>{children}</View> : null}
    </View>
  );
}

function Chevron() {
  const { language } = useLanguage();
  return <Ionicons name={language === 'ar' ? 'chevron-back' : 'chevron-forward'} size={14} color="#9AA4A8" />;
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
  const askDraft = t('locations.fiche.reportDraft', { numero: rental.numero, customer: customerName, vehicle: props.vehicleLabel });

  const circle = { width: 44, height: 44, borderRadius: 22, backgroundColor: Palette.card, borderWidth: 1, borderColor: '#E4E6E6', alignItems: 'center', justifyContent: 'center' } as const;
  const header = (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 16, paddingTop: 8, paddingBottom: 6 }}>
      <Pressable onPress={props.onBack} accessibilityRole="button" accessibilityLabel={t('common.back')} style={circle}>
        <Ionicons name={language === 'ar' ? 'chevron-forward' : 'chevron-back'} size={18} color={Palette.textPrimary} />
      </Pressable>
      <View style={{ flex: 1, gap: 4 }}>
        <HText weight="bold" size={13} style={{ writingDirection: 'ltr', fontFamily: 'Courier', letterSpacing: 0.3 }}>{rental.numero}</HText>
        <View style={{ alignSelf: 'flex-start', height: 20, borderRadius: 10, backgroundColor: Brand.graphite, paddingStart: 7, paddingEnd: 9, flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          <PulseDot size={8} color="#EC7A45" />
          <HText weight="bold" size={10} color={Brand.white} style={{ letterSpacing: 1.2 }}>{t('locations.late.statusPill')}</HText>
        </View>
      </View>
      <Pressable onPress={() => setHistoryOpen(true)} accessibilityRole="button" accessibilityLabel={t('locations.late.history.open')} style={{ ...circle, width: undefined, paddingHorizontal: 14, flexDirection: 'row', gap: 7 }}>
        <Ionicons name="time-outline" size={18} color={Palette.textPrimary} />
        <HText weight="bold" size={13}>{t('locations.late.history.open')}</HText>
      </Pressable>
      <GradientRingButton icon="sparkles" label={t('locations.late.menuAsk')} hint={t('locations.late.menuAskHint')} onPress={() => router.push({ pathname: '/chat/[id]', params: { id: 'nouveau', draft: askDraft } })} />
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
  const doneCount = ladder.states.filter((x) => x === 'done').length;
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

  return (
    <ThemedView className="flex-1">
      <SafeAreaView className="w-full flex-1" edges={['top', 'left', 'right']}>
        {header}
        <ScrollView contentContainerStyle={{ gap: 14, paddingHorizontal: 20, paddingTop: 12, paddingBottom: 48 }} keyboardShouldPersistTaps="handled">
          {/* ---------- le billet : photo, retard, frise, perforation, coûts */}
          <TicketCard
            photoPath={props.vehiclePhotoPath} vehicleName={props.vehicleLabel} plate={props.plate} vehicleId={rental.vehicleId} vehicleOpenLabel={t('locations.late.vehicle.open')}
            days={span.value} unitWord={unitWord} overdueSince={t('locations.late.overdueSince')} dueShort={t('locations.late.dueShort')} dueText={`${localDay(o.dueAt, language)} · ${localTime(o.dueAt)}`}
            rentedShare={(Date.parse(o.dueAt) - Date.parse(rental.dateDepartReel ?? rental.dateDebutPrevue)) / Math.max(1, nowMs - Date.parse(rental.dateDepartReel ?? rental.dateDebutPrevue))}
            rentedLabel={t('locations.late.frise.rented', { from: dayMonth(rental.dateDepartReel ?? rental.dateDebutPrevue, language), to: dayMonth(o.dueAt, language) }).toLocaleUpperCase(language)} todayLabel={t('locations.late.frise.today').toLocaleUpperCase(language)}
            cost={a ? {
              feeLabel: t('locations.late.cost.feeTile'), feeValue: o.mode !== 'none' ? money(a.fee) : null,
              feeSub: o.mode === 'hourly' ? t('locations.late.cost.perHour', { perHour: money(a.perHour), daily: money(a.daily) }) : t('locations.late.cost.perDay', { daily: money(a.daily) }),
              totalLabel: o.mode === 'none' ? t('locations.late.cost.dueTile') : t('locations.late.cost.totalTile'), totalValue: money(o.mode === 'none' ? a.balance : a.totalDue),
              totalSub: o.mode === 'none' ? t('locations.late.cost.dueSub') : t('locations.late.cost.totalSub', { balance: money(a.balance) }),
              cautionLabel: a.deposit > 0 ? t('locations.late.cost.cautionShort') : null, cautionValue: a.deposit > 0 ? money(a.deposit) : null, coverage: a.deposit > 0 ? a.coverage : null,
              coversLabel: a.coverage !== null ? t('locations.late.cost.coveredShort') : null,
            } : null}
            notes={[o.feeRunning ? t('locations.late.cost.running') : '', o.depositInsufficient ? t('locations.late.cost.depositShort') : ''].filter(Boolean)} />

          {/* ---------- le client */}
          <View style={{ borderRadius: 26, backgroundColor: Palette.card, borderWidth: 1, borderColor: '#E8EAEA', padding: 16, gap: 14 }}>
            <Pressable onPress={() => router.push({ pathname: '/clients/[id]', params: { id: o.customer.id } })} accessibilityRole="button" accessibilityLabel={`${customerName}, ${t('locations.late.client.docs')}`} style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
              <GradientAvatar initials={initialsOf(customerName)} />
              <View style={{ flex: 1, gap: 7 }}>
                <HText font="display" weight="bold" size={17} style={{ lineHeight: 20 }}>{customerName}</HText>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                  <View style={{ height: 22, borderRadius: 11, paddingHorizontal: 9, justifyContent: 'center', backgroundColor: '#F1F2F2' }}><HText weight="bold" size={11}>{t('locations.late.client.rentals', { count: o.customer.rentals })}</HText></View>
                  <View style={{ height: 22, borderRadius: 11, paddingHorizontal: 9, flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: o.customer.previousLate > 0 ? ORANGE_SOFT_BG : '#F1F2F2' }}>
                    {o.customer.previousLate === 0 ? <Ionicons name="checkmark" size={11} color={Brand.graphite} /> : null}
                    <HText weight="bold" size={11} color={o.customer.previousLate > 0 ? ORANGE_SOFT_FG : Brand.graphite}>{o.customer.previousLate > 0 ? t('locations.late.client.lateBefore', { count: o.customer.previousLate }) : t('locations.late.client.noLateBefore')}</HText>
                  </View>
                </View>
              </View>
            </Pressable>
            <Pressable onPress={() => router.push({ pathname: '/clients/[id]', params: { id: o.customer.id } })} accessibilityRole="button" style={{ height: 46, borderRadius: 15, backgroundColor: '#F4F4F3', paddingHorizontal: 14, flexDirection: 'row', alignItems: 'center', gap: 10 }}>
              <Ionicons name="id-card-outline" size={17} color={Brand.graphite} />
              <HText weight="bold" size={14} style={{ flex: 1 }}>{t('locations.late.client.docs')}</HText>
              <Chevron />
            </Pressable>
            {o.canBlock ? (
              <>
                <View style={{ height: 1, backgroundColor: SEPARATOR }} />
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
                  <View style={{ width: 36, height: 36, borderRadius: 12, backgroundColor: o.customer.blocked ? ORANGE_SOFT_BG : '#F1F2F2', alignItems: 'center', justifyContent: 'center' }}>
                    <Ionicons name="ban-outline" size={18} color={o.customer.blocked ? ORANGE_SOFT_FG : '#5E6466'} />
                  </View>
                  <View style={{ flex: 1, gap: 1 }}>
                    <HText weight="bold" size={14}>{t('locations.late.client.blockTitle')}</HText>
                    <HText size={12} color="#5E6466">{t(o.customer.blocked ? 'locations.late.client.blockedInfo' : 'locations.late.client.blockHint')}</HText>
                  </View>
                  <Switch value={o.customer.blocked} onValueChange={toggleBlock} disabled={actions.block.isPending} trackColor={{ true: '#CA531D', false: '#DADDDE' }} accessibilityLabel={t('locations.late.client.blockTitle')} />
                </View>
              </>
            ) : o.customer.blocked ? (
              <HText weight="semibold" size={13} color={ORANGE_SOFT_FG}>{t('locations.late.client.blockedInfo')}</HText>
            ) : null}
          </View>

          {/* ---------- que faire ? */}
          <View style={{ borderRadius: 28, backgroundColor: Palette.card, borderWidth: 1.5, borderColor: Brand.orange, paddingHorizontal: 16, paddingTop: 18, paddingBottom: 16, overflow: 'hidden' }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingBottom: 6 }}>
              <HText font="display" weight="bold" size={20}>{t('locations.late.ladder.heading')}</HText>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }} accessible accessibilityLabel={`${doneCount}/4`}>
                <View style={{ flexDirection: 'row', gap: 3 }}>{[0, 1, 2, 3].map((i) => <View key={i} style={{ width: 14, height: 5, borderRadius: 3, backgroundColor: i < doneCount ? '#CA531D' : '#E4E6E6' }} />)}</View>
                <HText weight="bold" size={12} color={ORANGE_SOFT_FG}>{`${doneCount}/4`}</HText>
              </View>
            </View>

            <Step n={1} first state={ladder.states[0]} title={t('locations.late.ladder.s1')} sub={callsSub}>
              <Pressable onPress={startCall} disabled={!phone} accessibilityRole="button" accessibilityLabel={maskPhone(phone) ? `${t('locations.late.ladder.callButton')} ${maskPhone(phone)}` : undefined} accessibilityState={{ disabled: !phone }} style={{ height: 54, borderRadius: 17, backgroundColor: '#CA531D', overflow: 'hidden', alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 10, opacity: phone ? 1 : 0.45 }}>
                <Shine />
                <View style={{ width: 30, height: 30, borderRadius: 15, backgroundColor: 'rgba(255,255,255,0.18)', alignItems: 'center', justifyContent: 'center' }}><Ionicons name="call-outline" size={15} color={Brand.white} /></View>
                <HText weight="bold" size={16} color={Brand.white}>{phone ? t('locations.late.ladder.callButton') : t('locations.late.ladder.callButtonNoPhone')}</HText>
              </Pressable>
              {questionOpen ? (
                <View style={{ gap: 6 }}>
                  <HText weight="semibold" size={11} color="#5E6466">{t('locations.late.ladder.question')}</HText>
                  <View accessibilityRole="radiogroup" style={{ flexDirection: 'row', borderRadius: 15, backgroundColor: '#F4F4F3', padding: 4, gap: 4 }}>
                    {(['joint', 'no_answer', 'voicemail'] as const).map((r) => (
                      <Pressable key={r} onPress={() => answer(r)} accessibilityRole="button" style={{ flex: 1, height: 40, borderRadius: 11, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 4 }}>
                        <HText weight="bold" size={12} style={{ textAlign: 'center', lineHeight: 14 }}>{t(`locations.late.ladder.answer.${r}`)}</HText>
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
                  <SmallButton label={t(ladder.noticeAt ? 'locations.late.ladder.prepareAgain' : 'locations.late.ladder.prepare')} icon={ladder.noticeAt ? 'refresh' : undefined} onPress={() => stepAction(3)} disabled={busy !== null} />
                </View>
              ) : <HText size={11} color={Palette.textSecondary}>{t('locations.late.ladder.ownerOnly')}</HText>} />

            <Step n={4} state={ladder.states[3]} title={t('locations.late.ladder.s4')} sub={ladder.fileAt ? t('locations.late.ladder.fileDone', { when: when(ladder.fileAt) }) : undefined}
              action={props.isOwner ? <SmallButton label={t(ladder.fileAt ? 'locations.late.ladder.prepareAgain' : 'locations.late.ladder.prepare')} onPress={() => stepAction(4)} disabled={busy !== null} /> : <HText size={11} color={Palette.textSecondary}>{t('locations.late.ladder.ownerOnly')}</HText>} />

            <View style={{ flexDirection: 'row', gap: 10, paddingTop: 14, borderTopWidth: 1, borderTopColor: SEPARATOR }}>
              <Pressable onPress={props.onStartReturn} accessibilityRole="button" style={{ flex: 1, height: 56, borderRadius: 18, backgroundColor: Brand.graphite, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, paddingHorizontal: 6 }}>
                <Ionicons name="arrow-undo-outline" size={16} color={Brand.white} />
                <HText weight="bold" size={14} color={Brand.white} style={{ flexShrink: 1, textAlign: 'center' }}>{t('locations.late.ladder.returns')}</HText>
              </Pressable>
              <Pressable onPress={props.onExtend} accessibilityRole="button" style={{ flex: 1, height: 56, borderRadius: 18, backgroundColor: '#F4F4F3', flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, paddingHorizontal: 6 }}>
                <Ionicons name="calendar-outline" size={16} color={Brand.graphite} />
                <HText weight="bold" size={14} style={{ flexShrink: 1, textAlign: 'center' }}>{t('locations.late.ladder.keeps')}</HText>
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

          {/* ---------- le dossier : quatre tuiles, puis la barre Location */}
          <HText font="display" weight="bold" size={20} style={{ paddingHorizontal: 4, paddingTop: 6 }}>{t('locations.late.file.title')}</HText>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: 12 }}>
            <DossierTile icon="document-text-outline" title={t('locations.late.file.contract')}
              sub={props.contract ? (props.contractSignedAt ? `✓ ${t('locations.late.file.signedPill')}` : props.contract.numero) : t('locations.late.file.noContract')} pill={props.contract ? undefined : t('locations.late.file.absent')}
              onPress={props.contract ? () => router.push(`/contrats/${props.contract?.id}` as never) : undefined} />
            <DossierTile icon="camera-outline" title={t('locations.late.file.state')} sub={departSub} chevron={props.departure.exists}
              onPress={props.departure.exists ? () => router.push({ pathname: '/locations/[id]/inspection-analyse', params: { id: rental.id, type: 'depart' } }) : undefined} />
            {props.canSeeTeam ? (
              <DossierTile icon="people-outline" title={t('locations.late.file.team')} sub={teamSub ?? t('locations.late.file.teamNone')} chevron={team.length > 0} onPress={team.length > 0 ? () => setTeamOpen((v) => !v) : undefined} />
            ) : null}
            <DossierTile icon="folder-open-outline" title={t('locations.late.file.documents')} sub={t('locations.late.file.documentsSub')} chevron onPress={() => router.push({ pathname: '/locations/[id]/documents', params: { id: rental.id } })} />
          </View>
          {props.canSeeTeam && teamOpen && team.length > 0 ? (
            <View style={{ ...card, padding: 14, gap: 8 }}>
              {team.map((e, i) => (
                <View key={`${e.action}-${i}`} style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 8 }}>
                  <HText size={12} weight="semibold" style={{ flexShrink: 1 }}>{`${t(`locations.late.file.teamEvent.${e.action}`)}${e.firstName ? ` · ${e.firstName}` : ''}`}</HText>
                  <HText size={12} color={Palette.textSecondary}>{localShort(e.at, nowMs, language, todayLabel)}</HText>
                </View>
              ))}
            </View>
          ) : null}

          <Pressable onPress={() => router.push({ pathname: '/locations/[id]/documents', params: { id: rental.id } })} accessibilityRole="button"
            style={{ borderRadius: 22, backgroundColor: Brand.graphite, padding: 16, flexDirection: 'row', alignItems: 'center', gap: 12, overflow: 'hidden' }}>
            <View style={{ width: 42, height: 42, borderRadius: 14, backgroundColor: 'rgba(236,122,69,0.16)', alignItems: 'center', justifyContent: 'center' }}><Ionicons name="card-outline" size={18} color="#EC7A45" /></View>
            <View style={{ flex: 1, gap: 2 }}>
              <HText size={12} color={MUTED_ON_DARK}>{t('locations.late.file.rental')}</HText>
              <HText font="display" weight="bold" size={18} color={Brand.white}>{rentalSub}</HText>
            </View>
            {canCollectNow ? (
              <Pressable onPress={() => setCollecting((v) => !v)} accessibilityRole="button" accessibilityLabel={t('locations.late.file.collect')} style={{ height: 42, borderRadius: 14, backgroundColor: Brand.white, paddingHorizontal: 18, alignItems: 'center', justifyContent: 'center' }}>
                <HText weight="bold" size={14} color={Brand.graphite}>{t('locations.late.file.collect')}</HText>
              </Pressable>
            ) : null}
          </Pressable>
          {collecting && canCollectNow ? <AddPaymentForm agencyId={rental.agencyId} rentalId={rental.id} startExpanded suggestedAmount={collectAmount} onRecorded={(p) => { setCollecting(false); props.onPaymentRecorded(p); void actions.refresh(); }} /> : null}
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
