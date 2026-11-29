import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, Alert, ScrollView } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useQuery, useQueryClient } from '@tanstack/react-query';

import { Button } from '@/components/form';
import { ThemedText } from '@/components/themed-text';
import { Palette } from '@/constants/theme';
import { endRentalNow } from '@/features/contracts/api';
import { computeRetardMinutes, isEarlyReturn } from '@/features/contracts/fees';
import { useContractForRental, useRecordReturn } from '@/features/contracts/hooks';
import { useCustomer } from '@/features/customers/hooks';
import { toInspectionState } from '@/features/departure/api';
import { conditionFromDamages, eighthsToPercent, toLegacyAccessories } from '@/features/departure/contract';
import { useRetourInspection } from '@/features/departure/hooks';
import { listFindings } from '@/features/inspections/v2-api';
import { errorDetail } from '@/features/return/error-detail';
import { closeBlockReason } from '@/features/return/flow';
import { ReturnHeader } from '@/features/return/return-header';
import { useDeparturePolicy, useRental } from '@/features/rentals/hooks';
import { useVehicle } from '@/features/vehicles/hooks';
import { displayName } from '@/features/vehicles/detail/names';
import { useLanguage } from '@/i18n/use-language';

/** Retour 3/3 : clôture. Le serveur refuse aussi la clôture si l'inspection exigée par l'agence n'est pas faite. */
export default function ReturnCloseScreen() {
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
  const queryClient = useQueryClient();
  const [working, setWorking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const findingsQuery = useQuery({ queryKey: ['retour-findings', retour?.id], queryFn: () => listFindings(retour?.id as string), enabled: !!retour && retour.version === 2 && !retour.skipped });

  const mode = policy?.inspectionRetourMode ?? 'obligatoire';
  // Obligatoire ou facultative, la clôture demande l'état au retour : inspection faite, ou passée avec raison (le serveur applique la règle « obligatoire »).
  const blocked = closeBlockReason({ inspection: state, mode }) !== null;
  const closed = rental?.statut === 'terminee';
  const subtitle = [vehicle ? displayName(vehicle) : '', customer?.nomComplet ?? ''].filter(Boolean).join(' · ');

  /** Retour avant la date prévue : on demande à l'employé sur quelle date clôturer (le prix n'est recalculé que s'il le choisit). */
  function askClose() {
    if (!rental) return;
    const nowISO = new Date().toISOString();
    if (isEarlyReturn(rental.dateFinPrevue, nowISO)) {
      const fmt = (iso: string) => new Date(iso).toLocaleString('fr-FR', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' });
      Alert.alert(t('retour.cloture.early.title'), t('retour.cloture.early.body', { planned: fmt(rental.dateFinPrevue), now: fmt(nowISO) }), [
        { text: t('retour.cloture.early.keep'), onPress: () => void close(false) },
        { text: t('retour.cloture.early.recalc'), onPress: () => void close(true) },
        { text: t('retour.cloture.early.cancel'), style: 'cancel' },
      ]);
      return;
    }
    void close(false);
  }

  async function close(recalculate: boolean) {
    if (!rental || !contract || !vehicle) return;
    setWorking(true);
    setError(null);
    try {
      if (recalculate) {
        await endRentalNow(rental.id);
        await queryClient.invalidateQueries({ queryKey: ['rentals', rental.id] });
      }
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
      <ReturnHeader current="cloture" subtitle={subtitle} />
      <ScrollView contentContainerStyle={{ gap: 14, padding: 20 }}>
        <ThemedText type="subtitle">{closed ? t('retour.cloture.done') : t('retour.cloture.title')}</ThemedText>
        <ThemedText type="small" themeColor="textSecondary">{closed ? t('retour.cloture.doneNote') : t('retour.cloture.intro')}</ThemedText>
        {blocked && !closed ? <ThemedText type="small" style={{ color: Palette.warning }}>{t('retour.cloture.blocked')}</ThemedText> : null}
        {error ? <ThemedText type="small" style={{ color: Palette.error }}>{`${t('retour.cloture.error')} (${error})`}</ThemedText> : null}
        {closed ? <Button label={t('retour.cloture.home')} onPress={() => router.replace(`/locations/${id}`)} /> : <Button label={t('retour.cloture.button')} loadingLabel={t('retour.cloture.working')} loading={working} disabled={blocked || !contract} onPress={askClose} />}
      </ScrollView>
    </SafeAreaView>
  );
}
