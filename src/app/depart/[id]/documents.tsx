import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, Alert, Modal, Pressable, ScrollView, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Button, DateField } from '@/components/form';
import { ThemedText } from '@/components/themed-text';
import { Brand, Palette } from '@/constants/theme';
import { useMyAgency } from '@/features/agency/hooks';
import { CustomerDocumentsSection } from '@/features/customers/customer-documents-section';
import type { DocumentOwner } from '@/features/customers/documents-api';
import { useCustomer } from '@/features/customers/hooks';
import { getDriverById } from '@/features/rentals/drivers-api';
import { blockingIssues, documentVerdict } from '@/features/departure/document-check';
import { documentsDone } from '@/features/departure/flow';
import { useSetDocumentExpiry } from '@/features/departure/hooks';
import { DepartureDayGate } from '@/features/departure/day-gate';
import { WizardHeader } from '@/features/departure/wizard-header';
import { canConfirmCheck, canOverrideCheck, confirmationState, issueMessageKey, overrideReasonValid, type DepartureParty } from '@/features/rentals/departure-check';
import { useConfirmDepartureCheck, useDepartureCheck, useOverrideDepartureCheck, useRental } from '@/features/rentals/hooks';
import { useVehicle } from '@/features/vehicles/hooks';
import { displayName } from '@/features/vehicles/detail/names';
import { useLanguage } from '@/i18n/use-language';
import { RentalGate } from '@/features/rentals/rental-gate';

const fmt = (iso: string, lang: string) => new Date(iso).toLocaleDateString(lang === 'ar' ? 'ar' : 'fr-FR', { day: '2-digit', month: 'short', year: 'numeric' });

/** Départ 1/3 : on vérifie les originaux. Une seule case à cocher ; les anomalies (permis expiré…) suivent la règle de l'agence. */
function DepartDocumentsScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t, language } = useLanguage();
  const { data: rental } = useRental(id);
  const { data: vehicle } = useVehicle(rental?.vehicleId);
  const { data: customer } = useCustomer(rental?.customerId);
  const agency = useMyAgency();
  const role = agency.data?.role ?? null;
  const checkQuery = useDepartureCheck(id);
  const confirm = useConfirmDepartureCheck(id);
  const setExpiry = useSetDocumentExpiry(id);
  const override = useOverrideDepartureCheck(id);
  const [overrideOpen, setOverrideOpen] = useState(false);
  const [overrideReason, setOverrideReason] = useState('');
  const [dateFor, setDateFor] = useState<string | null>(null);
  const [date, setDate] = useState<string | null>(null);
  const [scanOwner, setScanOwner] = useState<DocumentOwner | null>(null);

  const check = checkQuery.data;
  const done = documentsDone(check);
  const state = check ? confirmationState(check) : 'pending';
  const canConfirm = check ? canConfirmCheck(check, role) : false;
  const canOverride = check ? canOverrideCheck(check, role) : false;
  const subtitle = [vehicle ? displayName(vehicle) : '', customer?.nomComplet ?? ''].filter(Boolean).join(' · ');

  async function toggleOriginals() {
    if (!check || state === 'confirmed') return;
    // Case grisée sans explication = impression que « ça ne coche pas » : on dit toujours pourquoi.
    if (!canConfirm) {
      const reasons = blockingIssues(check).map((i) => `${i.party} : ${t(issueMessageKey({ code: i.code, severity: 'blocking' }))}`);
      if (reasons.length > 0) Alert.alert(t('departure.documents.cannotConfirm'), reasons.join('\n'));
      else if (check.policy.confirmationRole === 'manager' && role === 'employee') Alert.alert(t('departure.documents.cannotConfirm'), t('departure.documents.managerOnly'));
      return;
    }
    try { await confirm.mutateAsync(); } catch { Alert.alert(t('common.appName'), t('departure.documents.confirmError')); }
  }

  /** « Scanner le permis » : la fiche de documents s'ouvre ICI, dans une feuille ; à la fermeture la vérification est relue (l'employé ne quitte jamais le départ). */
  async function openScan(party: DepartureParty) {
    if (party.kind === 'client') { setScanOwner({ kind: 'customer', id: party.key }); return; }
    const driver = await getDriverById(party.key).catch(() => null);
    setScanOwner(driver?.linkedCustomerId ? { kind: 'customer', id: driver.linkedCustomerId } : { kind: 'driver', id: party.key });
  }

  async function closeScan() {
    setScanOwner(null);
    await checkQuery.refetch();
  }

  /** Dérogation : le départ est accepté malgré des documents non conformes. Raison obligatoire, tracée au nom de la personne. */
  async function saveOverride() {
    if (!overrideReasonValid(overrideReason)) return;
    try { await override.mutateAsync(overrideReason.trim()); setOverrideOpen(false); setOverrideReason(''); }
    catch { Alert.alert(t('common.appName'), t('departure.documents.override.error')); }
  }

  async function saveDate() {
    if (!dateFor || !date) return;
    try { await setExpiry.mutateAsync({ documentId: dateFor, isoDate: date }); setDateFor(null); setDate(null); }
    catch { Alert.alert(t('common.appName'), t('departure.documents.dateError')); }
  }

  function PartyBlock({ party }: { party: DepartureParty }) {
    const initials = party.name.split(/\s+/).map((w) => w[0]).slice(0, 2).join('').toUpperCase();
    return (
      <View className="gap-3 rounded-3xl border border-border bg-card p-4">
        <View className="flex-row items-center gap-3">
          <View className="h-10 w-10 items-center justify-center rounded-full bg-primary-soft"><ThemedText type="smallBold" themeColor="primary">{initials}</ThemedText></View>
          <View className="flex-1">
            <ThemedText type="smallBold">{party.name}</ThemedText>
            <ThemedText type="small" themeColor="textSecondary">{party.kind === 'client' && party.isDriver ? t('departure.documents.drivesHimself') : t(`locations.departureCheck.party.${party.kind}`)}</ThemedText>
          </View>
        </View>
        {party.documents.length === 0 ? <ThemedText type="small" themeColor="textSecondary">{t('departure.documents.noDocuments')}</ThemedText> : null}
        {party.documents.map((doc) => {
          // Verdict pour LA LOCATION : un document encore valide aujourd'hui mais qui expire avant la fin de la location est signalé.
          const verdict = documentVerdict(doc, party.issues, rental?.dateFinPrevue ?? new Date().toISOString());
          const unknown = verdict.kind === 'unknown';
          const expired = verdict.kind === 'expired';
          const beforeEnd = verdict.kind === 'beforeEnd';
          const problemColor = expired || verdict.blocking ? Palette.error : Palette.warning;
          return (
            <View key={doc.id} className="gap-2 rounded-2xl bg-background p-3">
              <View className="flex-row items-center justify-between gap-2">
                <ThemedText type="smallBold" style={{ flex: 1 }}>{t(`customer.documentTypes.${doc.type}`)}</ThemedText>
                <ThemedText type="smallBold" style={{ color: unknown || expired || beforeEnd ? problemColor : Palette.success }}>{unknown || expired || beforeEnd ? '⚠' : '✓'}</ThemedText>
              </View>
              <ThemedText type="small" style={{ color: unknown || expired || beforeEnd ? problemColor : Palette.textSecondary }}>
                {unknown ? t('departure.documents.expiryUnknown') : expired ? t('departure.documents.expired', { date: fmt(doc.expiresAt as string, language) }) : beforeEnd ? t('departure.documents.expiresBeforeEnd', { date: fmt(doc.expiresAt as string, language), end: fmt(rental?.dateFinPrevue ?? '', language) }) : t('departure.documents.valid', { date: fmt(doc.expiresAt as string, language) })}
              </ThemedText>
              {unknown ? (
                <View className="flex-row gap-3">
                  <Pressable onPress={() => void openScan(party)} className="rounded-full border border-border px-3 py-2"><ThemedText type="small">{t('departure.documents.scan')}</ThemedText></Pressable>
                  <Pressable onPress={() => { setDateFor(doc.id); setDate(null); }} className="rounded-full border border-border px-3 py-2"><ThemedText type="small">{t('departure.documents.enterDate')}</ThemedText></Pressable>
                </View>
              ) : null}
            </View>
          );
        })}
      </View>
    );
  }

  return (
    <SafeAreaView className="flex-1 bg-background" edges={['top', 'left', 'right', 'bottom']}>
      <WizardHeader current="documents" subtitle={subtitle} />
      {!check ? <View className="flex-1 items-center justify-center"><ActivityIndicator color={Palette.primary} /></View> : (
        <ScrollView contentContainerStyle={{ gap: 14, padding: 20, paddingBottom: 140 }}>
          <ThemedText type="subtitle">{t('departure.documents.title')}</ThemedText>
          {check.parties.map((party) => <PartyBlock key={party.key + party.kind} party={party} />)}
          <Pressable onPress={toggleOriginals} disabled={state === 'confirmed' || confirm.isPending} accessibilityRole="checkbox" accessibilityState={{ checked: state === 'confirmed' || state === 'not_required', disabled: !canConfirm && state !== 'confirmed' }} style={{ opacity: !canConfirm && state !== 'confirmed' ? 0.6 : 1 }} className="flex-row items-center gap-3 rounded-3xl border border-border bg-card p-4">
            <View style={{ width: 26, height: 26, borderRadius: 8, borderWidth: 2, borderColor: Brand.graphite, backgroundColor: state === 'confirmed' || state === 'not_required' ? Brand.graphite : 'transparent', alignItems: 'center', justifyContent: 'center' }}>
              {state === 'confirmed' || state === 'not_required' ? <ThemedText style={{ color: '#fff', lineHeight: 18 }}>✓</ThemedText> : null}
            </View>
            <View className="flex-1 gap-0.5">
              <ThemedText type="smallBold">{t('departure.documents.original')}</ThemedText>
              <ThemedText type="small" themeColor="textSecondary">{t('departure.documents.originalNote')}</ThemedText>
              {state === 'confirmed' && check.confirmation.confirmedAt ? <ThemedText type="small" style={{ color: Palette.success }}>{t('departure.documents.confirmedBy', { name: check.confirmation.confirmedByName ?? '—', date: fmt(check.confirmation.confirmedAt, language) })}</ThemedText> : null}
            </View>
          </Pressable>
          {check.override ? (
            <View className="gap-1 rounded-2xl p-3" style={{ backgroundColor: Palette.warningSoft }}>
              <ThemedText type="smallBold" style={{ color: Palette.warning }}>{t('departure.documents.override.active', { name: check.override.byName ?? '—', reason: check.override.reason })}</ThemedText>
            </View>
          ) : null}
          {canOverride && state !== 'confirmed' ? (
            <Pressable accessibilityRole="button" onPress={() => setOverrideOpen(true)} className="items-center rounded-full border border-border px-4 py-3">
              <ThemedText type="smallBold">{t('departure.documents.override.button')}</ThemedText>
            </Pressable>
          ) : null}
          {!canConfirm && state !== 'confirmed' && check.blockingCount > 0 ? <ThemedText type="small" style={{ color: Palette.error }}>{t('departure.documents.fixFirst')}</ThemedText> : null}
          {!canConfirm && state !== 'confirmed' && check.blockingCount === 0 && check.policy.confirmationRole === 'manager' && role === 'employee' ? <ThemedText type="small" themeColor="textSecondary">{t('departure.documents.managerOnly')}</ThemedText> : null}
        </ScrollView>
      )}
      <View className="absolute bottom-0 left-0 right-0 border-t border-border bg-background px-4 pb-6 pt-3">
        <Button label={t('departure.documents.continue')} disabled={!done} onPress={() => router.push({ pathname: '/depart/[id]/etat', params: { id } })} />
      </View>
      <Modal visible={scanOwner !== null} animationType="slide" onRequestClose={closeScan}>
        <SafeAreaView className="flex-1 bg-background" edges={['top', 'left', 'right', 'bottom']}>
          <View className="flex-row items-center justify-between px-5 py-3">
            <ThemedText type="subtitle">{t('departure.documents.scan')}</ThemedText>
            <Pressable onPress={closeScan} className="rounded-full border border-border px-4 py-2"><ThemedText type="smallBold">{t('departure.documents.backToDeparture')}</ThemedText></Pressable>
          </View>
          <ScrollView contentContainerStyle={{ padding: 20, paddingBottom: 60 }} keyboardShouldPersistTaps="handled">
            {scanOwner && rental ? <CustomerDocumentsSection agencyId={rental.agencyId} owner={scanOwner} canDelete={false} /> : null}
          </ScrollView>
        </SafeAreaView>
      </Modal>
      <Modal visible={overrideOpen} transparent animationType="slide" onRequestClose={() => setOverrideOpen(false)}>
        <View className="flex-1 justify-end bg-black/40">
          <View className="gap-3 rounded-t-3xl bg-background p-5 pb-8">
            <ThemedText type="subtitle">{t('departure.documents.override.title')}</ThemedText>
            <View className="rounded-2xl p-3" style={{ backgroundColor: Palette.warningSoft }}><ThemedText type="small" style={{ color: Palette.warning }}>{t('departure.documents.override.warning')}</ThemedText></View>
            <ThemedText type="smallBold">{t('departure.documents.override.reasonLabel')}</ThemedText>
            <TextInput value={overrideReason} onChangeText={setOverrideReason} multiline maxLength={500} placeholder={t('departure.documents.override.reasonPlaceholder')} placeholderTextColor={Palette.textSecondary} className="min-h-[80px] rounded-xl border border-border px-3 py-3" />
            <Button label={t('departure.documents.override.confirm')} disabled={!overrideReasonValid(overrideReason)} loading={override.isPending} onPress={saveOverride} />
            <Button variant="secondary" label={t('common.cancel')} onPress={() => setOverrideOpen(false)} />
          </View>
        </View>
      </Modal>
      <Modal visible={dateFor !== null} transparent animationType="slide" onRequestClose={() => setDateFor(null)}>
        <View className="flex-1 justify-end bg-black/40">
          <View className="gap-4 rounded-t-3xl bg-background p-5 pb-8">
            <ThemedText type="subtitle">{t('departure.documents.dateTitle')}</ThemedText>
            <DateField label={t('departure.documents.dateTitle')} value={date} onChange={setDate} relative={false} />
            <Button label={t('departure.documents.dateSave')} disabled={!date} loading={setExpiry.isPending} onPress={saveDate} />
            <Button variant="secondary" label={t('common.cancel')} onPress={() => setDateFor(null)} />
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

/** Écran du parcours : n'est montré que pour une location dans le bon état (sinon retour à la fiche de la location). */
export default function Route() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return (
    <RentalGate id={id} allowed={['confirmee', 'reservee']}>
      <DepartureDayGate id={id} current="documents">
        <DepartDocumentsScreen />
      </DepartureDayGate>
    </RentalGate>
  );
}
