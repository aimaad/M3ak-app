import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Button } from '@/components/form';
import { ThemedText } from '@/components/themed-text';
import { Palette } from '@/constants/theme';
import { useMyAgency } from '@/features/agency/hooks';
import { toInspectionState } from '@/features/departure/api';
import { canSkipInspection, etatDone, type SkipReason } from '@/features/departure/flow';
import { useDepartInspection, useRetourInspection, useSkipReturnInspection } from '@/features/departure/hooks';
import { SkipSheet, SkippedDashboard } from '@/features/departure/skip-ui';
import { useCustomer } from '@/features/customers/hooks';
import { canValidateRetenue, fuelDelta, kmDelta } from '@/features/return/flow';
import { ReturnHeader } from '@/features/return/return-header';
import { useDeparturePolicy, useRental } from '@/features/rentals/hooks';
import { useVehicle } from '@/features/vehicles/hooks';
import { displayName } from '@/features/vehicles/detail/names';
import { useLanguage } from '@/i18n/use-language';
import { RentalGate } from '@/features/rentals/rental-gate';

/** Retour 1/3 : l'état de la voiture au retour (tour, intérieur, carte des dommages comparée au départ), ou inspection passée avec une raison. */
function ReturnStateScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t } = useLanguage();
  const { data: rental } = useRental(id);
  const { data: vehicle } = useVehicle(rental?.vehicleId);
  const { data: customer } = useCustomer(rental?.customerId);
  const role = useMyAgency().data?.role ?? null;
  const policy = useDeparturePolicy(rental?.agencyId).data;
  const retourQuery = useRetourInspection(id);
  const departInspection = useDepartInspection(id).data ?? null;
  const skip = useSkipReturnInspection(id);
  const [sheet, setSheet] = useState(false);

  useFocusEffect(useCallback(() => { void retourQuery.refetch(); }, [retourQuery]));

  const retour = retourQuery.data ?? null;
  const state = toInspectionState(retour);
  const done = etatDone(state);
  const manager = canValidateRetenue(role, policy?.employeesCanValidateRetenue ?? true);
  const mandatory = (policy?.inspectionRetourMode ?? 'obligatoire') === 'obligatoire';
  const skippable = !!policy && canSkipInspection(policy.inspectionRetourMode, policy.allowSkipInspection, role);
  const subtitle = [vehicle ? displayName(vehicle) : '', customer?.nomComplet ?? ''].filter(Boolean).join(' · ');
  const km = kmDelta(departInspection?.kilometrage ?? rental?.kmDepart, retour?.kilometrage);
  const fuel = fuelDelta(departInspection?.fuelEighths, retour?.fuelEighths);
  // Inspection passée : ce qui empêche encore de continuer, dit clairement (au lieu d'un bouton gris sans explication).
  const missing = state.kind === 'skipped' && !done && retour
    ? [!retour.skipReasonCode ? t('retour.etat.missingReason') : null, retour.kilometrage === null ? t('retour.etat.missingKm') : null, retour.fuelEighths === null && !retour.hasDashboardPhoto ? t('retour.etat.missingFuel') : null].filter(Boolean).join(', ')
    : '';
  const reasonLabel = retour?.skipReasonCode ? t(`departure.etat.reasons.${retour.skipReasonCode}`) : '';

  function start() {
    if (!rental) return;
    router.push({ pathname: '/inspection/tour', params: { agencyId: rental.agencyId, vehicleId: rental.vehicleId, rentalId: rental.id, type: 'retour', returnTo: `/retour/${id}/etat` } });
  }

  async function confirmSkip(reason: SkipReason, text: string) {
    try { await skip.mutateAsync({ reason, text }); setSheet(false); }
    catch { Alert.alert(t('common.appName'), t('departure.etat.skipError')); }
  }

  return (
    <SafeAreaView className="flex-1 bg-background" edges={['top', 'left', 'right', 'bottom']}>
      <ReturnHeader current="etat" subtitle={subtitle} />
      {retourQuery.isLoading ? <View className="flex-1 items-center justify-center"><ActivityIndicator color={Palette.primary} /></View> : (
        <ScrollView contentContainerStyle={{ gap: 14, padding: 20, paddingBottom: 140 }}>
          <ThemedText type="subtitle">{t('retour.etat.title')}</ThemedText>
          {state.kind === 'skipped' && retour && rental ? (
            <SkippedDashboard inspection={retour} agencyId={rental.agencyId} reasonLabel={reasonLabel} onSaved={() => void retourQuery.refetch()} onUndo={start} />
          ) : done ? (
            <View className="gap-3 rounded-3xl border border-border bg-card p-4">
              <ThemedText type="smallBold" style={{ color: Palette.success }}>✓ {t('retour.etat.validated')}</ThemedText>
              <View className="flex-row gap-4">
                <View className="flex-1"><ThemedText type="small" themeColor="textSecondary">{t('retour.etat.km')}</ThemedText><ThemedText type="smallBold">{retour?.kilometrage?.toLocaleString('fr-FR') ?? '—'} km{km !== null ? ` · ${t('retour.etat.kmIncluded', { delta: km.toLocaleString('fr-FR') })}` : ''}</ThemedText></View>
                <View className="flex-1"><ThemedText type="small" themeColor="textSecondary">{t('retour.etat.fuel')}</ThemedText><ThemedText type="smallBold">{retour?.fuelEighths != null ? `${retour.fuelEighths}/8` : '—'}{fuel !== null && fuel !== 0 ? ` · ${t('retour.etat.fuelDelta', { delta: fuel })}` : ''}</ThemedText></View>
              </View>
              {!manager ? (
                <View className="gap-1 rounded-2xl bg-background p-3">
                  <ThemedText type="smallBold">{t('retour.etat.sentToManager')}</ThemedText>
                  <ThemedText type="small" themeColor="textSecondary">{t('retour.etat.sentToManagerNote')}</ThemedText>
                </View>
              ) : null}
            </View>
          ) : (
            <View className="gap-3 rounded-3xl border border-border bg-card p-4">
              <ThemedText type="small" themeColor="textSecondary">{t('retour.etat.intro')}</ThemedText>
              {!departInspection || departInspection.skipped ? <ThemedText type="small" style={{ color: Palette.warning }}>{t('retour.etat.noDeparture')}</ThemedText> : null}
              {mandatory ? <ThemedText type="small" style={{ color: Palette.warning }}>{t('retour.etat.mandatory')}</ThemedText> : null}
              <Button icon="camera-outline" label={state.kind === 'draft' ? t('retour.etat.resume') : t('retour.etat.start')} onPress={start} />
            </View>
          )}
          {!done && state.kind !== 'skipped' && skippable ? (
            <Pressable onPress={() => setSheet(true)} className="items-center py-2"><ThemedText type="small" themeColor="textSecondary" style={{ textDecorationLine: 'underline' }}>{t('retour.etat.skipLink')}</ThemedText></Pressable>
          ) : null}
        </ScrollView>
      )}
      <View className="absolute bottom-0 left-0 right-0 gap-2 border-t border-border bg-background px-4 pb-6 pt-3">
        {missing ? <ThemedText type="small" style={{ color: Palette.warning }}>{t('retour.etat.missingHint', { items: missing })}</ThemedText> : null}
        <Button label={t('retour.etat.continue')} disabled={!done} onPress={() => router.push({ pathname: manager ? '/retour/[id]/retenue' : '/retour/[id]/cloture', params: { id } })} />
      </View>
      <SkipSheet visible={sheet} onClose={() => setSheet(false)} pending={skip.isPending} onConfirm={confirmSkip} />
    </SafeAreaView>
  );
}

/** Écran du parcours : n'est montré que pour une location dans le bon état (sinon retour à la fiche de la location). */
export default function Route() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return (
    <RentalGate id={id} allowed={['en_cours', 'terminee']}>
      <ReturnStateScreen />
    </RentalGate>
  );
}
