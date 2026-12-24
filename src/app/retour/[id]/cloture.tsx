import { router, Stack, useLocalSearchParams } from 'expo-router';
import { clearOtherVehicle, otherVehicleEndDay, wantsOtherVehicle } from '@/features/return/follow-up';
import { localDayKey } from '@/features/rentals/planning';
import { useState } from 'react';
import { ActivityIndicator, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useQuery } from '@tanstack/react-query';

import { Button } from '@/components/form';
import { ThemedText } from '@/components/themed-text';
import { Palette } from '@/constants/theme';
import { computeRetardMinutes } from '@/features/contracts/fees';
import { useContractForRental, useRecordReturn } from '@/features/contracts/hooks';
import { useCustomer } from '@/features/customers/hooks';
import { toInspectionState } from '@/features/departure/api';
import { conditionFromDamages, eighthsToPercent, toLegacyAccessories } from '@/features/departure/contract';
import { useRetourInspection } from '@/features/departure/hooks';
import { listFindings } from '@/features/inspections/v2-api';
import { errorDetail } from '@/features/return/error-detail';
import { closeBlockReason } from '@/features/return/flow';
import { ReturnHeader } from '@/features/return/return-header';
import { ClosurePanel } from '@/features/rentals/closure-file/closure-panel';
import { AvenantSignatureCard } from '@/features/rentals/extension/avenant-signature';
import { useAvenants } from '@/features/rentals/extension/hooks';
import { pendingAvenants } from '@/features/rentals/extension/model';
import { useDeparturePolicy, useRental } from '@/features/rentals/hooks';
import { useVehicle } from '@/features/vehicles/hooks';
import { displayName } from '@/features/vehicles/detail/names';
import { useLanguage } from '@/i18n/use-language';
import { RentalGate } from '@/features/rentals/rental-gate';

/** Retour 3/3 : clôture. Le serveur refuse aussi la clôture si l'inspection exigée par l'agence n'est pas faite. */
function ReturnCloseScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t } = useLanguage();
  const { data: rental } = useRental(id);
  const { data: vehicle } = useVehicle(rental?.vehicleId);
  const { data: customer } = useCustomer(rental?.customerId);
  const policy = useDeparturePolicy(rental?.agencyId).data;
  const contract = useContractForRental(id).data ?? null;
  const retour = useRetourInspection(id).data ?? null;
  const state = toInspectionState(retour);
  const recordReturn = useRecordReturn();
  const avenants = useAvenants(id);
  const pending = pendingAvenants(avenants.data ?? []);
  const [working, setWorking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const findingsQuery = useQuery({ queryKey: ['retour-findings', retour?.id], queryFn: () => listFindings(retour?.id as string), enabled: !!retour && retour.version === 2 && !retour.skipped });

  const mode = policy?.inspectionRetourMode ?? 'obligatoire';
  // Obligatoire ou facultative, la clôture demande l'état au retour : inspection faite, ou passée avec raison (le serveur applique la règle « obligatoire »).
  const blocked = closeBlockReason({ inspection: state, mode }) !== null || pending.length > 0;
  const closed = rental?.statut === 'terminee';
  const subtitle = [vehicle ? displayName(vehicle) : '', customer?.nomComplet ?? ''].filter(Boolean).join(' · ');

  async function close() {
    if (!rental || !contract || !vehicle) return;
    setWorking(true);
    setError(null);
    try {
      const confirmed = (findingsQuery.data ?? []).filter((f) => f.decision === 'confirme');
      const present = toLegacyAccessories(retour?.equipment);
      await recordReturn.mutateAsync({
        rentalId: rental.id, contractId: contract.id,
        kmRetour: retour?.kilometrage ?? rental.kmDepart ?? vehicle.kilometrage,
        carburantRetour: eighthsToPercent(retour?.fuelEighths) ?? rental.carburantDepart ?? 100,
        // Aucun frais n'est appliqué ici : la retenue sur la caution est calculée et validée à l'étape précédente.
        input: { etatRetour: conditionFromDamages(confirmed), accessoiresRetour: present, observationsRetour: null, retardMinutes: computeRetardMinutes(rental.dateFinPrevue, new Date().toISOString()), fraisRetardPropose: 0, fraisCarburantPropose: 0, fraisJustification: null, appliquerFrais: false },
      });
    } catch (cause) {
      setError(errorDetail(cause));
    } finally {
      setWorking(false);
    }
  }

  if (!rental || !vehicle) return <SafeAreaView className="flex-1 items-center justify-center bg-background"><ActivityIndicator color={Palette.primary} /></SafeAreaView>;
  return (
    <SafeAreaView className="flex-1 bg-background" edges={['top', 'left', 'right', 'bottom']}>
      {/* L'avenant peut se signer ici : pas de geste de retour qui ferait quitter l'écran en signant. */}
      <Stack.Screen options={{ gestureEnabled: false }} />
      <ReturnHeader current="cloture" subtitle={subtitle} />
      <ScrollView contentContainerStyle={{ gap: 14, padding: 20 }}>
        <ThemedText type="subtitle">{closed ? t('retour.cloture.done') : t('retour.cloture.title')}</ThemedText>
        <ThemedText type="small" themeColor="textSecondary">{closed ? t('retour.cloture.doneNote') : t('retour.cloture.intro')}</ThemedText>
        {closed ? <ClosurePanel rentalId={rental.id} onGoToPayment={() => router.dismissTo(`/locations/${id}`)} /> : null}
        {pending.length > 0 && !closed ? <AvenantSignatureCard key={pending[0].id} rentalId={rental.id} agencyId={rental.agencyId} avenant={pending[0]} /> : null}
        {blocked && !closed && pending.length === 0 ? <ThemedText type="small" style={{ color: Palette.warning }}>{t('retour.cloture.blocked')}</ThemedText> : null}
        {error ? <ThemedText type="small" style={{ color: Palette.error }}>{`${t('retour.cloture.error')} (${error})`}</ThemedText> : null}
        {closed && wantsOtherVehicle(rental.id) ? (
          <View className="gap-2 rounded-3xl p-4" style={{ backgroundColor: '#FFF3EB', borderWidth: 1, borderColor: '#EC7A45' }}>
            <ThemedText type="smallBold" style={{ color: '#A8431A' }}>{t('retour.cloture.otherTitle', { name: customer?.nomComplet ?? '' })}</ThemedText>
            <ThemedText type="small" themeColor="textSecondary">{t('retour.cloture.otherNote')}</ThemedText>
            <Button label={t('retour.cloture.otherCta')} onPress={() => { router.replace({ pathname: '/locations/nouveau', params: { fromRental: rental.id, customerId: rental.customerId, date: localDayKey(new Date()), endDate: otherVehicleEndDay(rental.id) ?? '' } }); clearOtherVehicle(rental.id); }} />
          </View>
        ) : null}
        {closed ? <Button label={t('retour.cloture.home')} onPress={() => router.dismissTo(`/locations/${id}`)} /> : <Button label={t('retour.cloture.button')} loadingLabel={t('retour.cloture.working')} loading={working} disabled={blocked || !contract} onPress={close} />}
      </ScrollView>
    </SafeAreaView>
  );
}

/** Écran du parcours : n'est montré que pour une location dans le bon état (sinon retour à la fiche de la location). */
export default function Route() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return (
    <RentalGate id={id} allowed={['en_cours', 'terminee']}>
      <ReturnCloseScreen />
    </RentalGate>
  );
}
