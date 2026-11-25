import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, Alert, Modal, Pressable, ScrollView, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Button, FormField, Segmented } from '@/components/form';
import { ThemedText } from '@/components/themed-text';
import { Brand, Palette } from '@/constants/theme';
import { useMyAgency } from '@/features/agency/hooks';
import { saveSkipReadings, toInspectionState } from '@/features/departure/api';
import { canSkipInspection, etatDone, isFirstInspection, SKIP_REASONS, skipReasonValid, type SkipReason } from '@/features/departure/flow';
import { useDepartInspection, useSkipInspection, useVehicleInspectionStats } from '@/features/departure/hooks';
import { WizardHeader } from '@/features/departure/wizard-header';
import { useCustomer } from '@/features/customers/hooks';
import { useDeparturePolicy, useRental } from '@/features/rentals/hooks';
import { useVehicle } from '@/features/vehicles/hooks';
import { displayName } from '@/features/vehicles/detail/names';
import { useLanguage } from '@/i18n/use-language';

/** Départ 2/3 : l'état de la voiture. Inspection complète (tour, roues, intérieur, carte des dommages) ou, si l'agence le permet, passée avec une raison. */
export default function DepartEtatScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t } = useLanguage();
  const { data: rental } = useRental(id);
  const { data: vehicle } = useVehicle(rental?.vehicleId);
  const { data: customer } = useCustomer(rental?.customerId);
  const role = useMyAgency().data?.role ?? null;
  const policy = useDeparturePolicy(rental?.agencyId).data;
  const inspectionQuery = useDepartInspection(id);
  const stats = useVehicleInspectionStats(rental?.vehicleId);
  const skip = useSkipInspection(id);
  const [sheet, setSheet] = useState(false);
  const [reason, setReason] = useState<SkipReason | null>(null);
  const [text, setText] = useState('');
  const [km, setKm] = useState('');
  const [fuel, setFuel] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [showError, setShowError] = useState(false);

  // Retour d'un écran d'inspection : on relit l'état.
  useFocusEffect(useCallback(() => { void inspectionQuery.refetch(); }, [inspectionQuery]));

  const inspection = inspectionQuery.data ?? null;
  const state = toInspectionState(inspection);
  const done = etatDone(state);
  const mandatory = (policy?.inspectionDepartMode ?? 'obligatoire') === 'obligatoire';
  const skippable = !!policy && canSkipInspection(policy.inspectionDepartMode, policy.allowSkipInspection, role);
  const first = stats.data ? isFirstInspection(stats.data.inspectionCount, stats.data.damageCount) : false;
  const subtitle = [vehicle ? displayName(vehicle) : '', customer?.nomComplet ?? ''].filter(Boolean).join(' · ');
  const type = inspection?.type ?? (first ? 'reference' : 'depart');
  const returnTo = `/depart/${id}/etat`;

  function startInspection() {
    if (!rental) return;
    router.push({ pathname: '/inspection/tour', params: { agencyId: rental.agencyId, vehicleId: rental.vehicleId, rentalId: rental.id, type, returnTo } });
  }

  async function confirmSkip() {
    if (!reason || !skipReasonValid(reason, text)) return;
    try { await skip.mutateAsync({ reason, text }); setSheet(false); }
    catch { Alert.alert(t('common.appName'), t('departure.etat.skipError')); }
  }

  async function saveDashboard() {
    const value = Number(km);
    if (!inspection || !km || !Number.isFinite(value) || value < 0) { setShowError(true); return; }
    setSaving(true);
    try { await saveSkipReadings(inspection.id, Math.round(value), fuel === null ? null : Number(fuel)); await inspectionQuery.refetch(); }
    finally { setSaving(false); }
  }

  const reasonLabel = inspection?.skipReasonCode ? t(`departure.etat.reasons.${inspection.skipReasonCode}`) : '';

  return (
    <SafeAreaView className="flex-1 bg-background" edges={['top', 'left', 'right', 'bottom']}>
      <WizardHeader current="etat" subtitle={subtitle} />
      {inspectionQuery.isLoading ? <View className="flex-1 items-center justify-center"><ActivityIndicator color={Palette.primary} /></View> : (
        <ScrollView contentContainerStyle={{ gap: 14, padding: 20, paddingBottom: 140 }} keyboardShouldPersistTaps="handled">
          <ThemedText type="subtitle">{t('departure.etat.title')}</ThemedText>

          {state.kind === 'skipped' ? (
            <View className="gap-3 rounded-3xl border border-border bg-card p-4">
              <ThemedText type="smallBold">{t('departure.etat.skippedSummary', { reason: reasonLabel })}</ThemedText>
              <ThemedText type="small" themeColor="textSecondary">{t('departure.etat.dashboardNote')}</ThemedText>
              <FormField label={t('departure.etat.km')} value={km || (inspection?.kilometrage != null ? String(inspection.kilometrage) : '')} onChangeText={setKm} thousands unit="km" keyboardType="number-pad" error={t('departure.etat.kmRequired')} showError={showError} />
              <Segmented label={t('departure.etat.fuel')} options={['0', '1', '2', '3', '4', '5', '6', '7', '8'].map((v) => ({ value: v, label: v }))} value={fuel ?? (inspection?.fuelEighths != null ? String(inspection.fuelEighths) : null)} onChange={setFuel} />
              <Button variant="secondary" icon="camera-outline" label={inspection?.hasDashboardPhoto ? t('departure.etat.dashboardDone') : t('departure.etat.dashboardPhoto')} onPress={() => inspection && rental && router.push({ pathname: '/inspection/tableau', params: { inspectionId: inspection.id, agencyId: rental.agencyId } })} />
              <Button label={t('departure.etat.saveContinue')} loading={saving} onPress={saveDashboard} />
              {skippable ? <Pressable onPress={startInspection} className="self-start py-1"><ThemedText type="small" themeColor="primary">{t('departure.etat.undoSkip')}</ThemedText></Pressable> : null}
            </View>
          ) : done ? (
            <View className="gap-2 rounded-3xl border border-border bg-card p-4">
              <ThemedText type="smallBold" style={{ color: Palette.success }}>✓ {t('departure.etat.validated')}</ThemedText>
              <ThemedText type="small" themeColor="textSecondary">{t('departure.etat.validatedNote')}</ThemedText>
            </View>
          ) : (
            <View className="gap-3 rounded-3xl border border-border bg-card p-4">
              <ThemedText type="small" themeColor="textSecondary">{t('departure.etat.intro')}</ThemedText>
              {first || type === 'reference' ? <ThemedText type="smallBold" themeColor="primary">{t('departure.etat.firstInspection')}</ThemedText> : null}
              {mandatory ? <ThemedText type="small" style={{ color: Palette.warning }}>{t('departure.etat.mandatory')}</ThemedText> : null}
              <Button icon="camera-outline" label={state.kind === 'draft' ? t('departure.etat.resume') : t('departure.etat.start')} onPress={startInspection} />
            </View>
          )}

          {!done && state.kind !== 'skipped' && skippable ? (
            <Pressable onPress={() => { setSheet(true); setReason(null); setText(''); }} className="items-center py-2"><ThemedText type="small" themeColor="textSecondary" style={{ textDecorationLine: 'underline' }}>{t('departure.etat.skipLink')}</ThemedText></Pressable>
          ) : null}
        </ScrollView>
      )}
      <View className="absolute bottom-0 left-0 right-0 border-t border-border bg-background px-4 pb-6 pt-3">
        <Button label={t('departure.etat.continue')} disabled={!done} onPress={() => router.push({ pathname: '/depart/[id]/signature', params: { id } })} />
      </View>

      <Modal visible={sheet} transparent animationType="slide" onRequestClose={() => setSheet(false)}>
        <View className="flex-1 justify-end bg-black/40">
          <View className="gap-3 rounded-t-3xl bg-background p-5 pb-8">
            <ThemedText type="subtitle">{t('departure.etat.skipTitle')}</ThemedText>
            <View className="rounded-2xl p-3" style={{ backgroundColor: Palette.warningSoft }}><ThemedText type="small" style={{ color: Palette.warning }}>{t('departure.etat.skipWarning')}</ThemedText></View>
            <ThemedText type="smallBold">{t('departure.etat.skipReasonLabel')}</ThemedText>
            {SKIP_REASONS.map((code) => (
              <Pressable key={code} onPress={() => setReason(code)} accessibilityRole="radio" accessibilityState={{ selected: reason === code }} className="flex-row items-center gap-3 rounded-2xl border border-border bg-card p-3" style={reason === code ? { borderColor: Brand.orange } : undefined}>
                <View style={{ width: 20, height: 20, borderRadius: 10, borderWidth: 2, borderColor: reason === code ? Brand.orange : Palette.border, backgroundColor: reason === code ? Brand.orange : 'transparent' }} />
                <ThemedText type="small">{t(`departure.etat.reasons.${code}`)}</ThemedText>
              </Pressable>
            ))}
            {reason === 'autre' ? <TextInput value={text} onChangeText={setText} placeholder={t('departure.etat.reasonText')} placeholderTextColor={Palette.textSecondary} className="rounded-xl border border-border px-3 py-3" /> : null}
            <Button label={t('departure.etat.skipConfirm')} disabled={!skipReasonValid(reason, text)} loading={skip.isPending} onPress={confirmSkip} />
            <Button variant="secondary" label={t('common.cancel')} onPress={() => setSheet(false)} />
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}
