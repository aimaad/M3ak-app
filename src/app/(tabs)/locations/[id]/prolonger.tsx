import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { Ionicons } from '@expo/vector-icons';
import { ActivityIndicator, Alert, Animated, PanResponder, Pressable, ScrollView, View } from 'react-native';
import { Calendar, type DateData } from 'react-native-calendars';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Brand, Palette } from '@/constants/theme';
import { useAgencyDetails, useMyAgency, useMyProfile } from '@/features/agency/hooks';
import { useCustomer } from '@/features/customers/hooks';
import { HText, MicroLabel } from '@/features/dashboard/home-ui';
import { useSigningLock } from '@/features/signatures/use-signing-lock';
import { saveAvenantSignature } from '@/features/signatures/api';
import { buildSignature, isSignatureDrawn } from '@/features/signatures/signature';
import { SignaturePad } from '@/features/signatures/signature-pad';
import { bookedDates } from '@/features/rentals/availability';
import { setCalendarLocale } from '@/features/rentals/calendar-locale';
import { BOOKED_DAY_MARK, CALENDAR_THEME } from '@/features/rentals/calendar-theme';
import { buildAndUploadAvenantPdf } from '@/features/rentals/extension/avenant-document';
import { useExtendRental, useExtensionPreview } from '@/features/rentals/extension/hooks';
import { daysBetween, earliestLateEnd, endFromCalendarDay, EXTENSION_OPTIONS, extensionErrorKey, canCancelConflicts, isLateAt, lateDuration, newEndForDays, type ExtensionMode, type PayWhen } from '@/features/rentals/extension/model';
import { useRental, useVehicleRentals } from '@/features/rentals/hooks';
import { useVehicle } from '@/features/vehicles/hooks';
import { wantOtherVehicle } from '@/features/return/follow-up';
import { useLanguage } from '@/i18n/use-language';
import { safeBack } from '@/lib/navigation';


/** Prolonger la location (feuille sombre de la maquette) : durée en plus, disponibilité et prix du serveur, mode client présent / à distance, avenant. */
export default function ExtendScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t, language } = useLanguage();
  setCalendarLocale(language);
  const locale = language === 'ar' ? 'ar-MA' : 'fr-FR';
  const { data: rental } = useRental(id);
  const { data: customer } = useCustomer(rental?.customerId);
  const { data: vehicle } = useVehicle(rental?.vehicleId);
  const vehicleRentals = useVehicleRentals(rental?.vehicleId);
  const agencyQuery = useMyAgency();
  const details = useAgencyDetails(agencyQuery.data?.agencyId);
  const profile = useMyProfile(agencyQuery.data?.agencyId);
  const extend = useExtendRental();

  // Instant fixé à l'ouverture : sert à savoir si la location est en retard et à partir de quand compter les jours (le serveur recalcule tout).
  const [nowMs] = useState(() => Date.now());
  // Date de retour pour laquelle l'employé a confirmé l'annulation des réservations qui gênent (change de date = à reconfirmer).
  const [cancelFor, setCancelFor] = useState<string | null>(null);
  const [days, setDays] = useState<number | null>(2);
  const [customEnd, setCustomEnd] = useState<string | null>(null);
  const [calendarOpen, setCalendarOpen] = useState(false);
  const [pay, setPay] = useState<PayWhen>('maintenant');
  const [mode, setMode] = useState<ExtensionMode>('present');
  const [step, setStep] = useState<'form' | 'client'>('form');
  const [error, setError] = useState<string | null>(null);
  const [paths, setPaths] = useState<string[]>([]);
  const [size, setSize] = useState({ width: 0, height: 0 });
  const [drawing, setDrawing] = useState(false);
  const [busy, setBusy] = useState(false);
  // Glisser la petite barre vers le bas referme la feuille (en plus de la croix).
  const [dragY] = useState(() => new Animated.Value(0));
  const grabber = useMemo(() => PanResponder.create({
    onStartShouldSetPanResponder: () => true,
    onMoveShouldSetPanResponder: (_, g) => g.dy > 4,
    onPanResponderMove: (_, g) => { if (g.dy > 0) dragY.setValue(g.dy); },
    onPanResponderRelease: (_, g) => {
      if (g.dy > 90 || g.vy > 0.8) safeBack('/locations');
      else Animated.spring(dragY, { toValue: 0, useNativeDriver: true }).start();
    },
  }), [dragY]);
  useSigningLock(drawing);
  const handleDrawing = useCallback((v: boolean) => setDrawing(v), []);
  const handlePad = useCallback((p: string[], s: { width: number; height: number }) => { setPaths(p); setSize(s); }, []);

  const newEnd = useMemo(() => {
    if (!rental) return null;
    if (customEnd) return customEnd;
    return days ? newEndForDays(rental.dateFinPrevue, days, nowMs) : null;
  }, [rental, days, customEnd, nowMs]);
  const preview = useExtensionPreview(rental?.id, newEnd);
  const forClient = useExtensionPreview(rental?.id, step === 'client' ? newEnd : null, true);
  const disabledDates = useMemo(() => bookedDates((vehicleRentals.data ?? []).filter((r) => r.id !== rental?.id)), [vehicleRentals.data, rental?.id]);

  if (!rental) {
    return <View style={{ flex: 1, backgroundColor: '#3A4144', alignItems: 'center', justifyContent: 'center' }}><ActivityIndicator color="#FFFFFF" /></View>;
  }

  const fmtDay = (iso: string) => new Date(iso).toLocaleDateString(locale, { weekday: 'short', day: 'numeric', month: 'short' });
  const fmtTime = (iso: string) => new Date(iso).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
  const mad = (n: number) => `${Math.round(n).toLocaleString('fr-FR')} MAD`;
  const customerName = customer?.nomComplet ?? '';
  const vehicleLabel = vehicle ? `${vehicle.marque} ${vehicle.modele}` : '';
  const p = preview.data;
  // Location en retard : le retard est facturé à part ; les jours choisis comptent à partir d'aujourd'hui.
  const late = isLateAt(rental.dateFinPrevue, nowMs);
  const lateMinutes = Math.max(0, Math.floor((nowMs - Date.parse(rental.dateFinPrevue)) / 60_000));
  const lateParts = lateDuration(lateMinutes);
  const lateDurationText = lateParts.days > 0 ? t('locations.extend.late.durDaysHours', { days: lateParts.days, hours: lateParts.hours }) : t('locations.extend.late.durHours', { hours: lateParts.hours, minutes: lateParts.minutes });
  const extraDays = newEnd
    ? Math.max(1, late ? (p?.late?.futureDays ?? Math.ceil((Date.parse(newEnd) - nowMs) / 86_400_000)) : (p?.extraDays ?? daysBetween(rental.dateFinPrevue, newEnd)))
    : 0;
  const started = rental.statut === 'en_cours';
  const hasConflict = p ? !p.free : false;
  const cancelOk = hasConflict && cancelFor === newEnd;
  const conflict = hasConflict && !cancelOk;
  const conflicts = p?.conflicts ?? [];
  const cancellable = canCancelConflicts(conflicts);
  const conflictNames = conflicts.map((c) => c.client).filter(Boolean).join(', ');
  const conflictPaid = conflicts.some((c) => c.hasPayment);
  const plusLabel = t(extraDays === 1 ? 'locations.extend.plusOne' : 'locations.extend.plusMany', { count: extraDays });

  async function run(signaturePath: string | null) {
    if (!rental || !newEnd) return;
    setError(null);
    setBusy(true);
    try {
      const done = await extend.mutateAsync({ rentalId: rental.id, newEndIso: newEnd, mode, pay, signaturePath, cancelConflicts: cancelOk });
      let pdfOk = true;
      try {
        await buildAndUploadAvenantPdf({
          avenantId: done.avenantId, agencyId: rental.agencyId, rentalId: rental.id, rentalNumero: rental.numero, customerName, vehicleLabel,
          plate: vehicle?.immatriculation ?? '', agencyName: agencyQuery.data?.agencyName ?? '', details: details.data, employeeFirstName: profile.data?.nomComplet?.split(' ')[0] ?? null,
        });
      } catch {
        pdfOk = false;
      }
      if (!pdfOk) Alert.alert(t('common.appName'), t('locations.extend.pdfFailed'));
      router.replace({ pathname: '/locations/[id]/documents', params: { id: rental.id, avenant: done.avenantId, encaisser: pay === 'maintenant' ? '1' : '0' } });
    } catch (err) {
      setError(t(extensionErrorKey(err)));
      setStep('form');
    } finally {
      setBusy(false);
    }
  }

  function onPrimary() {
    if (!p || (!p.free && !cancelOk) || !newEnd) return;
    if (mode === 'present') { setPaths([]); setStep('client'); return; }
    Alert.alert(t('locations.extend.remote.confirmTitle'), t('locations.extend.remote.confirmBody', { name: customerName, date: fmtDay(newEnd) }), [
      { text: t('common.cancel'), style: 'cancel' },
      { text: t('locations.extend.remote.confirmYes'), onPress: () => void run(null) },
    ]);
  }

  function goReturn() {
    if (!rental) return;
    // Le client en retard doit rendre cette voiture (retour obligatoire) ; à la clôture, l'app lui propose une AUTRE voiture.
    wantOtherVehicle(rental.id, newEnd ? newEnd.slice(0, 10) : null);
    router.replace({ pathname: '/retour/[id]/etat', params: { id: rental.id } });
  }

  function askCancelAndExtend() {
    if (!newEnd) return;
    Alert.alert(
      t('locations.extend.conflict.confirmTitle', { clients: conflictNames }),
      t('locations.extend.conflict.confirmBody', { clients: conflictNames, current: customerName, refund: conflictPaid ? t('locations.extend.conflict.refund') : '' }),
      [
        { text: t('common.cancel'), style: 'cancel' },
        { text: t('locations.extend.conflict.confirmYes'), style: 'destructive', onPress: () => setCancelFor(newEnd) },
      ],
    );
  }

  async function signAndExtend() {
    if (!rental || !isSignatureDrawn(paths) || size.width <= 0) return;
    setBusy(true);
    setError(null);
    try {
      const path = await saveAvenantSignature(rental.agencyId, rental.id, buildSignature(paths, size.width, size.height));
      await run(path);
    } catch (err) {
      setError(t(extensionErrorKey(err)));
      setBusy(false);
    }
  }

  const marked: Record<string, object> = {};
  for (const d of disabledDates) marked[d] = { ...BOOKED_DAY_MARK };
  if (newEnd) marked[newEnd.slice(0, 10)] = { startingDay: true, endingDay: true, color: Palette.primary, textColor: Brand.white };
  const minDate = (late ? earliestLateEnd(rental.dateFinPrevue, nowMs) : new Date(Date.parse(rental.dateFinPrevue) + 86_400_000).toISOString()).slice(0, 10);

  const sheet = (children: React.ReactNode) => (
    <View style={{ flex: 1, backgroundColor: '#3A4144' }}>
      {/* Pas de geste de fermeture (glisser vers le bas, bord de l'écran) pendant la signature : on ferme avec la croix. */}
      <Stack.Screen options={{ gestureEnabled: step !== 'client' && !drawing, fullScreenGestureEnabled: false }} />
      <Pressable style={{ height: 40 }} onPress={() => safeBack('/locations')} accessibilityRole="button" accessibilityLabel={t('locations.extend.close')} />
      <Animated.View style={{ flex: 1, transform: [{ translateY: dragY }] }}>
        <SafeAreaView edges={['bottom', 'left', 'right']} style={{ flex: 1, backgroundColor: '#F6F6F5', borderTopLeftRadius: 30, borderTopRightRadius: 30 }}>
          <View {...grabber.panHandlers} style={{ height: 44, justifyContent: 'center' }} accessibilityRole="adjustable" accessibilityLabel={t('locations.extend.close')}>
            <View style={{ alignSelf: 'center', width: 44, height: 5, borderRadius: 3, backgroundColor: '#C9CDCF' }} />
          </View>
          <Pressable onPress={() => safeBack('/locations')} accessibilityRole="button" accessibilityLabel={t('locations.extend.close')} hitSlop={6}
            style={{ position: 'absolute', end: 14, top: 6, width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: '#ECEEEE' }}>
            <Ionicons name="close" size={20} color="#202527" />
          </Pressable>
          {children}
        </SafeAreaView>
      </Animated.View>
    </View>
  );

  if (step === 'client' && newEnd) {
    const c = forClient.data;
    return sheet(
      <ScrollView scrollEnabled={!drawing} contentContainerStyle={{ padding: 20, gap: 14 }}>
        <View style={{ backgroundColor: '#202527', borderRadius: 12, paddingVertical: 10, paddingHorizontal: 14 }} accessibilityRole="alert">
          <HText weight="bold" size={13} color="#FFFFFF">{t('contract.sign.clientMode')}</HText>
        </View>
        <HText weight="bold" size={22} font="display">{t('locations.extend.sign.title')}</HText>
        <HText size={14}>{t('locations.extend.sign.read', { numero: rental.numero, date: `${fmtDay(newEnd)} · ${fmtTime(newEnd)}` })}</HText>
        <View style={{ backgroundColor: '#FFFFFF', borderRadius: 20, borderWidth: 1, borderColor: '#E2E4E5', padding: 16, gap: 6 }}>
          <HText size={13} color={Palette.textSecondary}>{`${customerName} · ${vehicleLabel}`}</HText>
          <HText size={13}>{t('locations.extend.sign.change', { from: fmtDay(rental.dateFinPrevue), to: fmtDay(newEnd), plus: plusLabel })}</HText>
          {c?.extraTotal !== null && c?.extraTotal !== undefined ? <HText weight="bold" size={22} font="display">{mad(c.extraTotal)}</HText> : <ActivityIndicator color={Palette.primary} />}
          <HText size={12} color={Palette.textSecondary}>{t(pay === 'maintenant' ? 'locations.extend.sign.payNow' : 'locations.extend.sign.payLater')}</HText>
        </View>
        <HText weight="semibold" size={13}>{t('locations.extend.sign.padLabel', { name: customerName })}</HText>
        <View style={{ height: 180 }}>
          <SignaturePad height={180} clearLabel={t('profil.signature.clear')} placeholder={t('contract.sign.padPlaceholder')} onChange={handlePad} onDrawingChange={handleDrawing} />
        </View>
        {error ? <HText size={13} color={Palette.error}>{error}</HText> : null}
        <Pressable onPress={() => void signAndExtend()} disabled={busy || !isSignatureDrawn(paths) || forClient.data === undefined} accessibilityRole="button"
          style={{ height: 54, borderRadius: 18, alignItems: 'center', justifyContent: 'center', backgroundColor: Brand.orange, opacity: busy || !isSignatureDrawn(paths) ? 0.5 : 1 }}>
          {busy ? <ActivityIndicator color="#FFFFFF" /> : <HText weight="bold" size={15} color="#FFFFFF">{t('locations.extend.sign.confirm')}</HText>}
        </Pressable>
        <Pressable onPress={() => setStep('form')} accessibilityRole="button" style={{ minHeight: 44, alignItems: 'center', justifyContent: 'center' }}>
          <HText weight="bold" size={13} color={Palette.textSecondary}>{t('common.back')}</HText>
        </Pressable>
      </ScrollView>
    );
  }

  const availGood = p?.free;
  return sheet(
    <ScrollView contentContainerStyle={{ padding: 20, gap: 16 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <View style={{ flex: 1, gap: 2 }}>
          <HText weight="bold" size={22} font="display">{t('locations.extend.title')}</HText>
          <HText size={13} color={Palette.textSecondary}>{[vehicleLabel, customerName].filter(Boolean).join(' · ')}</HText>
        </View>
        <Pressable onPress={() => safeBack('/locations')} accessibilityRole="button" accessibilityLabel={t('locations.extend.close')} style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: '#E9EAEA', alignItems: 'center', justifyContent: 'center' }}>
          <HText weight="bold" size={16}>×</HText>
        </Pressable>
      </View>

      {late ? (
        <View style={{ borderRadius: 18, padding: 14, gap: 4, backgroundColor: '#FFF3EB', borderWidth: 1, borderColor: '#EC7A45' }} accessibilityRole="alert">
          <HText weight="bold" size={15} color="#A8431A">{t('locations.extend.late.title', { duration: lateDurationText })}</HText>
          {p?.late ? (
            p.late.mode === 'none' || p.late.fee === 0
              ? <HText size={12} color="#4A5153">{t('locations.extend.late.noFee')}</HText>
              : p.late.fee !== null
                ? <HText weight="semibold" size={13} color="#A8431A">{`${t('locations.extend.late.feeLine', { rule: t(`locations.extend.late.rule.${p.late.mode}`) })} · ${mad(p.late.fee)}`}</HText>
                : null
          ) : null}
          <HText size={12} color="#4A5153">{t('locations.extend.late.fromToday')}</HText>
        </View>
      ) : null}

      {!late ? (
        <View style={{ borderRadius: 18, padding: 14, gap: 2, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#E2E4E5' }}>
          <HText weight="bold" size={14}>{t(rental.statut === 'en_cours' ? 'locations.extend.context.running' : 'locations.extend.context.upcoming', { date: fmtDay(rental.statut === 'en_cours' ? rental.dateFinPrevue : rental.dateDebutPrevue) })}</HText>
          <HText size={12} color="#4A5153">{t(rental.statut === 'en_cours' ? 'locations.extend.context.runningNote' : 'locations.extend.context.upcomingNote')}</HText>
        </View>
      ) : null}

      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <View style={{ flex: 1, height: 74, borderRadius: 18, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#E2E4E5', paddingHorizontal: 14, justifyContent: 'center', gap: 2 }}>
          <MicroLabel>{t('locations.extend.planned')}</MicroLabel>
          <HText weight="bold" size={15} color={Palette.textSecondary} style={{ textDecorationLine: 'line-through' }}>{fmtDay(rental.dateFinPrevue)}</HText>
          <HText size={12} color={Palette.textSecondary}>{fmtTime(rental.dateFinPrevue)}</HText>
        </View>
        <HText weight="bold" size={18}>→</HText>
        <View style={{ flex: 1, height: 74, borderRadius: 18, backgroundColor: '#FFFFFF', borderWidth: 1.5, borderColor: conflict ? '#C42B4B' : '#CA531D', paddingHorizontal: 14, justifyContent: 'center', gap: 2 }}>
          <HText weight="bold" size={11} color={conflict ? '#C42B4B' : '#B5481A'}>{t('locations.extend.newReturn')}</HText>
          <HText weight="bold" size={15}>{newEnd ? fmtDay(newEnd) : '—'}</HText>
          <HText size={12} color={Palette.textSecondary}>{newEnd ? `${fmtTime(newEnd)} · ${plusLabel}` : ''}</HText>
        </View>
      </View>

      <View style={{ gap: 8 }}>
        <HText weight="semibold" size={13}>{t('locations.extend.duration')}</HText>
        <View style={{ flexDirection: 'row', gap: 8 }}>
          {EXTENSION_OPTIONS.map((n) => {
            const on = !customEnd && days === n;
            return (
              <Pressable key={n} onPress={() => { setDays(n); setCustomEnd(null); setCalendarOpen(false); }} accessibilityRole="button" accessibilityState={{ selected: on }}
                style={{ flex: 1, height: 46, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: on ? '#202527' : '#FFFFFF', borderWidth: 1, borderColor: on ? '#202527' : '#E2E4E5' }}>
                <HText weight="bold" size={14} color={on ? '#FFFFFF' : '#202527'}>{n === 7 ? t('locations.extend.optWeek') : t(n === 1 ? 'locations.extend.optOne' : 'locations.extend.optMany', { count: n })}</HText>
              </Pressable>
            );
          })}
        </View>
        <Pressable onPress={() => setCalendarOpen((v) => !v)} accessibilityRole="button" style={{ minHeight: 36, justifyContent: 'center' }}>
          <HText weight="bold" size={13} color="#B5481A">{t('locations.extend.pickDate')}</HText>
        </Pressable>
        {calendarOpen && late ? <HText size={12} color="#A8431A">{t('locations.extend.late.minDate')}</HText> : null}
        {calendarOpen ? (
          <Calendar
            minDate={minDate} markedDates={marked} firstDay={1} markingType="period" theme={CALENDAR_THEME} style={{ borderRadius: 24, overflow: 'hidden' }}
            onDayPress={(d: DateData) => {
              if (disabledDates.includes(d.dateString)) return;
              setCustomEnd(endFromCalendarDay(rental.dateFinPrevue, d.dateString));
              setDays(null);
            }}
          />
        ) : null}
      </View>

      <View accessibilityRole="alert" style={{ borderRadius: 18, padding: 14, flexDirection: 'row', gap: 12, alignItems: 'flex-start', backgroundColor: p ? (availGood ? '#E5F5EC' : cancelOk ? '#FFF3EB' : '#FCE8EC') : '#FFFFFF', borderWidth: 1, borderColor: p ? (availGood ? '#A8DCC0' : cancelOk ? '#EC7A45' : '#F0A5B4') : '#E2E4E5' }}>
        <View style={{ width: 28, height: 28, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: p ? (availGood ? '#1A7F53' : '#C42B4B') : '#C9CDCF' }}>
          {preview.isFetching && !p ? <ActivityIndicator color="#FFFFFF" size="small" /> : <HText weight="bold" size={14} color="#FFFFFF">{availGood ? '✓' : '!'}</HText>}
        </View>
        <View style={{ flex: 1, gap: 3 }}>
          {!p ? (
            <HText weight="bold" size={14}>{preview.isError ? t(extensionErrorKey(preview.error)) : t('locations.extend.checking')}</HText>
          ) : availGood ? (
            <>
              <HText weight="bold" size={14}>{t('locations.extend.free', { date: fmtDay(p.newEnd) })}</HText>
              <HText size={12} color="#4A5153">{t('locations.extend.freeText')}</HText>
            </>
          ) : cancelOk ? (
            <>
              <HText weight="bold" size={14} color="#A8431A">{t('locations.extend.conflict.willCancel', { clients: conflictNames })}</HText>
              <Pressable onPress={() => setCancelFor(null)} accessibilityRole="button" style={{ minHeight: 36, justifyContent: 'center' }}>
                <HText weight="bold" size={13} color="#A8431A">{t('locations.extend.conflict.keep')}</HText>
              </Pressable>
            </>
          ) : (
            <>
              <HText weight="bold" size={14}>{t('locations.extend.conflict.title')}</HText>
              <HText size={12} color="#4A5153">{t(started ? 'locations.extend.conflict.text' : 'locations.extend.conflict.upcomingText', { client: p.conflictClient ?? conflictNames, date: p.conflictFrom ? fmtDay(p.conflictFrom) : '', time: p.conflictFrom ? fmtTime(p.conflictFrom) : '', current: customerName })}</HText>
              <HText weight="semibold" size={12} color="#4A5153">{cancellable ? t(started ? 'locations.extend.conflict.advice' : 'locations.extend.conflict.upcomingAdvice', { client: p.conflictClient ?? conflictNames, current: customerName }) : t('locations.extend.conflict.startedText', { client: conflictNames })}</HText>
            </>
          )}
        </View>
      </View>

      {p?.amountsVisible && p.extraTotal !== null && (availGood || cancelOk) ? (
        <View style={{ backgroundColor: '#FFFFFF', borderRadius: 20, borderWidth: 1, borderColor: '#E2E4E5', paddingVertical: 14, paddingHorizontal: 16 }}>
          {late && p.late && p.late.fee !== null && p.late.fee > 0 ? <Line label={t('locations.extend.late.feeLine', { rule: t(`locations.extend.late.rule.${p.late.mode}`) })} value={mad(p.late.fee)} /> : null}
          <Line label={t(late ? 'locations.extend.late.daysFromToday' : 'locations.extend.daysLine', { count: extraDays, price: Math.round(p.perDay ?? 0).toLocaleString('fr-FR') })} value={mad(p.daysPrice ?? 0)} />
          {(p.optionsPrice ?? 0) > 0 ? <Line label={t('locations.extend.optionsLine', { count: extraDays })} value={mad(p.optionsPrice ?? 0)} /> : null}
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', paddingTop: 10 }}>
            <HText weight="bold" size={14}>{t('locations.extend.payExtra')}</HText>
            <HText weight="bold" size={22} font="display">{mad(p.extraTotal)}</HText>
          </View>
          <HText size={11} color={Palette.textSecondary}>{t('locations.extend.priceNote')}</HText>
        </View>
      ) : availGood || cancelOk ? (
        <HText size={12} color={Palette.textSecondary}>{t('locations.extend.priceHidden')}</HText>
      ) : null}

      <Segmented label={t('locations.extend.payWhen')} value={pay} onChange={setPay} options={[{ v: 'maintenant', label: t('locations.extend.payNow') }, { v: 'au_retour', label: t('locations.extend.payLater') }]} />
      <Segmented label={t('locations.extend.mode')} value={mode} onChange={setMode} options={[{ v: 'present', label: t('locations.extend.modePresent') }, { v: 'distance', label: t('locations.extend.modeRemote') }]} />

      {error ? <HText size={13} color={Palette.error}>{error}</HText> : null}
      <View style={{ gap: 10, paddingBottom: 12 }}>
        {conflict ? (
          <>
            {started ? <Pressable onPress={goReturn} accessibilityRole="button" style={{ minHeight: 54, borderRadius: 18, alignItems: 'center', justifyContent: 'center', backgroundColor: '#202527', paddingHorizontal: 16, paddingVertical: 10 }}>
              <HText weight="bold" size={15} color="#FFFFFF" style={{ textAlign: 'center' }}>{t('locations.extend.conflict.returnCta')}</HText>
            </Pressable> : null}
            {cancellable ? (
              <Pressable onPress={askCancelAndExtend} accessibilityRole="button" style={{ minHeight: 50, borderRadius: 18, alignItems: 'center', justifyContent: 'center', borderWidth: 1.5, borderColor: '#CA531D', paddingHorizontal: 16, paddingVertical: 10 }}>
                <HText weight="bold" size={14} color="#A8431A" style={{ textAlign: 'center' }}>{t('locations.extend.conflict.forceCta')}</HText>
              </Pressable>
            ) : null}
            <Pressable onPress={() => router.push({ pathname: '/locations/calendrier', params: { consult: '1' } })} accessibilityRole="button" style={{ minHeight: 40, alignItems: 'center', justifyContent: 'center' }}>
              <HText weight="bold" size={13} color={Palette.textSecondary}>{t('locations.extend.ctaPlanning')}</HText>
            </Pressable>
          </>
        ) : (
          <Pressable onPress={onPrimary} disabled={!p || busy} accessibilityRole="button" style={{ height: 54, borderRadius: 18, alignItems: 'center', justifyContent: 'center', backgroundColor: Brand.orange, opacity: !p || busy ? 0.5 : 1 }}>
            {busy ? <ActivityIndicator color="#FFFFFF" /> : <HText weight="bold" size={15} color="#FFFFFF">{t(mode === 'present' ? 'locations.extend.ctaSign' : 'locations.extend.cta')}</HText>}
          </Pressable>
        )}
        <HText size={12} color={Palette.textSecondary} style={{ textAlign: 'center' }}>{t(mode === 'present' ? 'locations.extend.footerPresent' : 'locations.extend.footerRemote')}</HText>
      </View>
    </ScrollView>
  );
}

const seg = (on: boolean) => ({ borderRadius: 11, alignItems: 'center' as const, justifyContent: 'center' as const, backgroundColor: on ? '#FFFFFF' : 'transparent' });
function Segmented<T extends string>({ value, options, onChange, label }: { value: T; options: { v: T; label: string }[]; onChange: (v: T) => void; label: string }) {
  return (
    <View accessibilityRole="radiogroup" accessibilityLabel={label} style={{ height: 48, borderRadius: 14, backgroundColor: '#E2E4E5', padding: 4, flexDirection: 'row', gap: 4 }}>
      {options.map((o) => (
        <Pressable key={o.v} onPress={() => onChange(o.v)} accessibilityRole="radio" accessibilityState={{ checked: value === o.v }} style={[seg(value === o.v), { flex: 1 }]}>
          <HText weight={value === o.v ? 'bold' : 'medium'} size={14} color={value === o.v ? '#202527' : Palette.textSecondary}>{o.label}</HText>
        </Pressable>
      ))}
    </View>
  );
}

function Line({ label, value }: { label: string; value: string }) {
  return (
    <View style={{ flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 7 }}>
      <HText size={13} color={Palette.textSecondary}>{label}</HText>
      <HText weight="semibold" size={13}>{value}</HText>
    </View>
  );
}
