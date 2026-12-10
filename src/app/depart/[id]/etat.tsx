import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Button } from '@/components/form';
import { ThemedText } from '@/components/themed-text';
import { Palette } from '@/constants/theme';
import { useMyAgency } from '@/features/agency/hooks';
import { toInspectionState } from '@/features/departure/api';
import { canSkipInspection, etatDone, isFirstInspection, type SkipReason } from '@/features/departure/flow';
import { SkipSheet, SkippedDashboard } from '@/features/departure/skip-ui';
import { useDepartInspection, useSkipInspection, useVehicleInspectionStats } from '@/features/departure/hooks';
import { DepartureDayGate } from '@/features/departure/day-gate';
import { WizardHeader } from '@/features/departure/wizard-header';
import { useCustomer } from '@/features/customers/hooks';
import { useDeparturePolicy, useRental } from '@/features/rentals/hooks';
import { useVehicle } from '@/features/vehicles/hooks';
import { displayName } from '@/features/vehicles/detail/names';
import { useLanguage } from '@/i18n/use-language';
import { RentalGate } from '@/features/rentals/rental-gate';

/** Départ 2/3 : l'état de la voiture. Inspection complète (tour, roues, intérieur, carte des dommages) ou, si l'agence le permet, passée avec une raison. */
function DepartEtatScreen() {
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

  async function confirmSkip(reason: SkipReason, text: string) {
    try { await skip.mutateAsync({ reason, text }); setSheet(false); }
    catch { Alert.alert(t('common.appName'), t('departure.etat.skipError')); }
  }

  const reasonLabel = inspection?.skipReasonCode ? t(`departure.etat.reasons.${inspection.skipReasonCode}`) : '';

  return (
    <SafeAreaView className="flex-1 bg-background" edges={['top', 'left', 'right', 'bottom']}>
      <WizardHeader current="etat" subtitle={subtitle} />
      {inspectionQuery.isLoading ? <View className="flex-1 items-center justify-center"><ActivityIndicator color={Palette.primary} /></View> : (
        <ScrollView contentContainerStyle={{ gap: 14, padding: 20, paddingBottom: 140 }} keyboardShouldPersistTaps="handled">
          <ThemedText type="subtitle">{t('departure.etat.title')}</ThemedText>

          {state.kind === 'skipped' && inspection && rental ? (
            <SkippedDashboard inspection={inspection} agencyId={rental.agencyId} reasonLabel={reasonLabel} onSaved={() => void inspectionQuery.refetch()} onUndo={skippable ? startInspection : undefined} />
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
            <Pressable onPress={() => setSheet(true)} className="items-center py-2"><ThemedText type="small" themeColor="textSecondary" style={{ textDecorationLine: 'underline' }}>{t('departure.etat.skipLink')}</ThemedText></Pressable>
          ) : null}
        </ScrollView>
      )}
      <View className="absolute bottom-0 left-0 right-0 border-t border-border bg-background px-4 pb-6 pt-3">
        <Button label={t('departure.etat.continue')} disabled={!done} onPress={() => router.push({ pathname: '/depart/[id]/signature', params: { id } })} />
      </View>

      <SkipSheet visible={sheet} onClose={() => setSheet(false)} pending={skip.isPending} onConfirm={confirmSkip} />
    </SafeAreaView>
  );
}

/** Écran du parcours : n'est montré que pour une location dans le bon état (sinon retour à la fiche de la location). */
export default function Route() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return (
    <RentalGate id={id} allowed={['confirmee', 'reservee']}>
      <DepartureDayGate id={id} current="etat">
        <DepartEtatScreen />
      </DepartureDayGate>
    </RentalGate>
  );
}
