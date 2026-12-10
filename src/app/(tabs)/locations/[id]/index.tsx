import { useSectionScroll } from '@/features/vehicles/use-section-scroll';
import { router, useLocalSearchParams } from 'expo-router';
import { ActivityIndicator, Alert, Linking, Pressable, ScrollView, View } from 'react-native';
import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Button } from '@/components/button';
import { Card } from '@/components/card';
import { CollapsibleSection } from '@/components/collapsible-section';
import { ScreenHeader } from '@/components/screen-header';
import { InfoRow } from '@/components/info-row';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { useMyAgency } from '@/features/agency/hooks';
import { endRentalNow } from '@/features/contracts/api';
import { isEarlyReturn } from '@/features/contracts/fees';
import { useContractForRental } from '@/features/contracts/hooks';
import { useCustomer } from '@/features/customers/hooks';
import { useDeposit } from '@/features/deposits/hooks';
import { useInspectionForRental } from '@/features/inspections/hooks';
import { AddPaymentForm } from '@/features/payments/add-payment-form';
import { usePaymentsForRental } from '@/features/payments/hooks';
import { ExtendRentalForm } from '@/features/rentals/extend-rental-form';
import { RENTAL_CONFLICT_ERROR } from '@/features/rentals/api';
import { overlappingRentalIds } from '@/features/rentals/availability';
import { useCancelRental, useConfirmRental, useDepartureCheck, useDeparturePolicy, useRental, useVehicleRentals } from '@/features/rentals/hooks';
import { RentalAccessoriesSection } from '@/features/rentals/rental-accessories-section';
import { RentalDriversSection } from '@/features/rentals/rental-drivers-section';
import { OverlapBadge, ReassignBadge } from '@/features/rentals/overlap-badge';
import { RentalDossier } from '@/features/rentals/rental-dossier';
import { RentalJourney } from '@/features/rentals/rental-journey';
import { useVehicle } from '@/features/vehicles/hooks';
import { toInspectionState } from '@/features/departure/api';
import { DepartCard, DossierHeader, FiguresRow, PeriodCard } from '@/features/departure/dossier-ui';
import { departSteps, moneyVisibility } from '@/features/departure/flow';
import { displayName } from '@/features/vehicles/detail/names';
import { useDepartInspection, useRetourInspection } from '@/features/departure/hooks';
import { canValidateRetenue, returnSteps } from '@/features/return/flow';
import { ReturnArea } from '@/features/return/return-area';
import { useReturnRules } from '@/features/return/settings-hooks';
import { whatsappLink } from '@/features/rentals/booking/confirmation-message';
import { useSettlement } from '@/features/return/hooks';
import { useLanguage } from '@/i18n/use-language';
import { Palette } from '@/constants/theme';
import { useRefreshOnFocus } from '@/hooks/use-refresh-on-focus';

/** La liste de contrôle n'a de sens que tant que le départ n'est pas enregistré. */
function rentalConfirmedId(rental: { id: string; statut: string } | null | undefined): string | undefined {
  return rental && (rental.statut === 'confirmee' || rental.statut === 'reservee') ? rental.id : undefined;
}

export default function LocationDetailScreen() {
  // Les onglets restent montés : on recharge ces données quand l'écran redevient visible (voir use-refresh-on-focus.ts).
  useRefreshOnFocus([['rentals'], ['vehicles'], ['payments'], ['deposits'], ['contracts']]);
  const { id, prolonger } = useLocalSearchParams<{ id: string; prolonger?: string }>();
  // « Prolonger » depuis Ma Flotte : la section de prolongation s'ouvre d'elle-même et la page défile jusqu'à elle.
  const openExtend = prolonger === '1';
  const { scrollRef, onSectionLayout, onScrollBeginDrag } = useSectionScroll<'prolonger'>(openExtend ? 'prolonger' : null);
  const { t } = useLanguage();
  const queryClient = useQueryClient();
  const { data: rental, isLoading, isError } = useRental(id);
  const { data: vehicle } = useVehicle(rental?.vehicleId);
  const { data: customer } = useCustomer(rental?.customerId);
  const { data: deposit } = useDeposit(rental?.id);
  const { data: payments = [] } = usePaymentsForRental(rental?.id);
  const vehicleRentalsQuery = useVehicleRentals(rental?.vehicleId);
  const { data: inspectionDepart } = useInspectionForRental(rental?.id, 'depart');
  const { data: inspectionRetour } = useInspectionForRental(rental?.id, 'retour');
  const { data: contract } = useContractForRental(rental?.id);
  const agencyQuery = useMyAgency();
  const departureCheck = useDepartureCheck(rentalConfirmedId(rental));
  const policyQuery = useDeparturePolicy(rental?.agencyId);
  const departInspection = useDepartInspection(rental?.id).data ?? null;
  const retourInspection = useRetourInspection(rental?.id).data ?? null;
  const [now] = useState(() => Date.now());
  const cancelRental = useCancelRental();
  const confirmRental = useConfirmRental();

  const driversEditable =
    rental?.statut === 'en_attente_confirmation' || rental?.statut === 'confirmee' || rental?.statut === 'reservee';
  const canCancel = rental?.statut === 'en_attente_confirmation' || rental?.statut === 'confirmee' || rental?.statut === 'reservee';
  const canExtend =
    rental?.statut === 'en_attente_confirmation' ||
    rental?.statut === 'confirmee' ||
    rental?.statut === 'reservee' ||
    rental?.statut === 'en_cours';
  const soldeRestant = rental ? Math.max(0, (rental.prixTotal ?? 0) - rental.acomptePaye) : 0;
  const role = agencyQuery.data?.role ?? null;
  const visibility = moneyVisibility(role, policyQuery.data?.employeesCanCollect ?? false);
  const inspectionState = toInspectionState(departInspection);
  const contractSigned = !!contract && ['signe', 'en_cours', 'cloture'].includes(contract.statut);
  const depart = departSteps({ check: departureCheck.data, inspection: inspectionState, contractSigned, inspectionSigned: inspectionState.kind === 'signed' });
  // La retenue est lisible par le propriétaire, le responsable et l'employé quand l'agence l'autorise (réglage activé par défaut).
  const employeesCanValidate = policyQuery.data?.employeesCanValidateRetenue ?? true;
  const retenueVisible = canValidateRetenue(role, employeesCanValidate);
  const settlement = useSettlement(rental?.id, retenueVisible && (rental?.statut === 'en_cours' || rental?.statut === 'terminee')).data ?? null;
  const rules = useReturnRules(visibility.figures && rental?.statut === 'en_cours' ? rental.agencyId : undefined).data;
  const retour = returnSteps({ role, employeesCanValidate, inspection: toInspectionState(retourInspection), rentalClosed: rental?.statut === 'terminee', settlementDone: !!settlement?.validatedAt || (rental?.cautionMontant ?? 0) <= 0 });
  function openReturn() {
    if (!rental) return;
    const key = retour.currentKey ?? 'etat';
    router.push({ pathname: key === 'etat' ? '/retour/[id]/etat' : key === 'retenue' ? '/retour/[id]/retenue' : '/retour/[id]/cloture', params: { id: rental.id } });
  }
  /** Retour avant la date prévue : on demande tout de suite (avant l'inspection) de garder les dates et le prix, ou de passer à la date actuelle et recalculer le prix. */
  function startReturn() {
    if (!rental) return;
    const nowISO = new Date().toISOString();
    if (rental.statut === 'en_cours' && (retour.currentKey ?? 'etat') === 'etat' && isEarlyReturn(rental.dateFinPrevue, nowISO)) {
      const fmt = (iso: string) => new Date(iso).toLocaleString('fr-FR', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' });
      Alert.alert(t('retour.early.title'), t('retour.early.body', { planned: fmt(rental.dateFinPrevue), now: fmt(nowISO) }), [
        { text: t('retour.early.keep'), onPress: openReturn },
        {
          text: t('retour.early.recalc'),
          onPress: async () => {
            try {
              await endRentalNow(rental.id);
              await queryClient.invalidateQueries({ queryKey: ['rentals', rental.id] });
              openReturn();
            } catch {
              Alert.alert(t('common.appName'), t('retour.early.error'));
            }
          },
        },
        { text: t('retour.early.cancel'), style: 'cancel' },
      ]);
      return;
    }
    openReturn();
  }
  const isDepartPhase = rental?.statut === 'confirmee' || rental?.statut === 'reservee';
  const startedAlready = depart.steps.some((step) => step.status === 'done');
  function startDepart() {
    if (!rental) return;
    const key = depart.currentKey ?? 'signature';
    router.push({ pathname: key === 'documents' ? '/depart/[id]/documents' : key === 'etat' ? '/depart/[id]/etat' : '/depart/[id]/signature', params: { id: rental.id } });
  }
  const skipNote = visibility.figures && departInspection?.skipped && departInspection.skipReasonCode
    ? t('departure.dossier.skippedBy', { name: departInspection.skippedByName ?? '—', reason: departInspection.skipReasonCode === 'autre' ? (departInspection.skipReasonText ?? '') : t(`departure.etat.reasons.${departInspection.skipReasonCode}`) })
    : null;
  const statusLine = visibility.figures
    ? `${t('departure.dossier.statusConfirmed')} · ${rental && rental.acomptePrevu > 0 ? t('departure.dossier.depositAsked', { amount: rental.acomptePrevu.toLocaleString('fr-FR') }) : t('departure.dossier.noDeposit')}`
    : t('departure.dossier.statusConfirmed');

  async function handleCancel() {
    if (!rental) return;
    Alert.alert(t('locations.cancelAction'), undefined, [
      { text: t('common.cancel'), style: 'cancel' },
      {
        text: t('locations.cancelAction'),
        style: 'destructive',
        onPress: () =>
          cancelRental.mutate(rental.id, {
            // Une fois annulée, la réservation n'a plus rien à faire sur cet écran : retour à la liste (jamais une page figée).
            onSuccess: () => (router.canGoBack() ? router.back() : router.replace('/locations')),
            onError: () => Alert.alert(t('common.appName'), t('locations.booking.success.cancelFailed')),
          }),
      },
    ]);
  }

  function handleConfirm() {
    if (!rental) return;
    confirmRental.mutate(rental.id, {
      onError: (error) =>
        Alert.alert(t('common.appName'), t(error instanceof Error && error.message === RENTAL_CONFLICT_ERROR ? 'locations.confirmConflict' : 'locations.confirmError')),
    });
  }

  if (isLoading || isError || !rental) {
    return (
      <ThemedView className="flex-1">
        <SafeAreaView className="w-full flex-1" edges={['top', 'left', 'right']}>
          <ScreenHeader title={t('locations.detailsTitle')} showBack />
          <View className="flex-1 items-center justify-center px-8">
            {isLoading ? (
              <ActivityIndicator color={Palette.primary} />
            ) : (
              <ThemedText type="default" themeColor="textSecondary" className="text-center">
                {isError ? t('locations.loadError') : t('locations.notFound')}
              </ThemedText>
            )}
          </View>
        </SafeAreaView>
      </ThemedView>
    );
  }

  const journeyProps = {
    rental, role: agencyQuery.data?.role ?? null, contract, inspectionDepart, inspectionRetour, deposit, departureCheck: departureCheck.data, payments,
    onConfirm: handleConfirm, confirming: confirmRental.isPending,
  };

  return (
    <ThemedView className="flex-1">
      <SafeAreaView className="w-full flex-1" edges={['top', 'left', 'right']}>
        <ScreenHeader
          title={vehicle ? `${vehicle.marque} ${vehicle.modele}` : t('locations.unknownVehicle')}
          showBack
        />

        <ScrollView ref={scrollRef} onScrollBeginDrag={onScrollBeginDrag} contentContainerClassName="gap-6 px-6 pb-10">
          {overlappingRentalIds(vehicleRentalsQuery.data ?? []).has(rental.id) ? (
            <View className="gap-1 rounded-2xl border border-error/30 bg-error-soft p-4">
              <OverlapBadge />
              <ThemedText type="small" style={{ color: Palette.error }}>
                {t('locations.overlap.warning')}
              </ThemedText>
            </View>
          ) : null}

          <DossierHeader rental={rental} vehicle={vehicle} customerName={customer?.nomComplet ?? '—'} />
          <PeriodCard rental={rental} />

          {rental.statut === 'en_attente_confirmation' ? (
            <View className="gap-3 rounded-3xl border border-border bg-card p-4">
              <ThemedText type="subtitle">{t('departure.dossier.confirmCard')}</ThemedText>
              <ThemedText type="small" themeColor="textSecondary">{t('departure.dossier.confirmCardNote')}</ThemedText>
              <Button label={t('locations.confirmAction')} onPress={handleConfirm} loading={confirmRental.isPending} />
            </View>
          ) : null}

          {isDepartPhase ? <DepartCard rental={rental} steps={depart.steps} now={now} statusLine={statusLine} resume={startedAlready} onStart={startDepart} /> : null}
          
          {rental.statut === 'terminee' && visibility.figures && rental.cautionMontant > 0 && !settlement?.validatedAt && retourInspection?.version === 2 ? (
            <Button label={t('retour.retenue.validateAll')} onPress={() => router.push({ pathname: '/retour/[id]/retenue', params: { id: rental.id } })} />
          ) : null}
          {rental.statut === 'en_cours' && visibility.figures && rules?.lateMode === 'extend' ? (
            <Button variant="secondary" icon="logo-whatsapp" label={t('retour.rules.offerTitle')} onPress={() => void Linking.openURL(whatsappLink(customer?.telephone, t('retour.rules.offerWhatsapp', { customer: customer?.nomComplet ?? '', vehicle: vehicle ? displayName(vehicle) : '' })))} />
          ) : null}
          {skipNote ? <ThemedText type="small" style={{ color: Palette.warning }}>{skipNote}</ThemedText> : null}

          {visibility.figures ? <FiguresRow total={rental.prixTotal ?? 0} toCollect={soldeRestant} deposit={rental.cautionMontant} /> : null}

          {rental.reassignReason === 'late_return' ? <Card className="gap-1"><ReassignBadge /><ThemedText type="small">{t('locations.reassign.body')}</ThemedText></Card> : null}

          <RentalAccessoriesSection rental={rental} canSeePrices={visibility.figures} money={(value) => `${value.toLocaleString('fr-FR')} MAD`} />

          <ReturnArea
            rental={rental}
            departInspection={departInspection}
            card={{ rental, steps: retour.steps, now, resume: retour.steps.some((s) => s.status === 'done'), onStart: startReturn }}
            journey={journeyProps}
          />
          {rental.statut === 'terminee' ? <RentalJourney {...journeyProps} /> : null}

          {visibility.figures ? (
          <View className="gap-3">
            <ThemedText type="smallBold">{t('locations.dossier.title')}</ThemedText>
            <RentalDossier
              rental={rental}
              vehicle={vehicle}
              contract={contract}
              inspectionDepart={inspectionDepart}
              inspectionRetour={inspectionRetour}
              deposit={deposit}
              payments={payments}
            />
          </View>
          ) : null}

          <View className="gap-3">
            <ThemedText type="smallBold">{t('locations.detailsSection')}</ThemedText>

            <CollapsibleSection title={t('locations.drivers.sectionTitle')}>
              <RentalDriversSection
                rental={rental}
                customer={customer ?? null}
                maxAdditional={policyQuery.data?.maxAdditionalDrivers}
                editable={driversEditable}
              />
            </CollapsibleSection>

            {canExtend || (openExtend && rental.statut === 'terminee' && visibility.figures) ? (
              <View onLayout={onSectionLayout('prolonger')}>
                <CollapsibleSection title={t('locations.extend.title')} defaultOpen={openExtend}>
                  <ExtendRentalForm rental={rental} />
                </CollapsibleSection>
              </View>
            ) : null}

            {deposit && visibility.paymentsAndDeposit ? (
              <CollapsibleSection title={t('locations.cautionSection')}>
                <Card padded={false} className="px-4">
                  <InfoRow label={t('locations.cautionBlocked')} value={`${deposit.montantBloque.toLocaleString('fr-FR')} MAD`} />
                  <InfoRow label={t('locations.cautionRetained')} value={`${deposit.montantRetenu.toLocaleString('fr-FR')} MAD`} />
                  <View className="flex-row items-center justify-between py-3">
                    <ThemedText type="default" themeColor="textSecondary">
                      {t('locations.cautionReturned')}
                    </ThemedText>
                    <ThemedText type="smallBold">{`${deposit.montantRestitue.toLocaleString('fr-FR')} MAD`}</ThemedText>
                  </View>
                </Card>
              </CollapsibleSection>
            ) : null}

            {visibility.paymentsAndDeposit ? (
            <CollapsibleSection title={t('locations.paymentsSection')} badge={payments.length > 0 ? String(payments.length) : undefined}>
              <View className="gap-3">
                {payments.length === 0 ? (
                  <ThemedText type="small" themeColor="textSecondary">
                    {t('locations.noPayments')}
                  </ThemedText>
                ) : (
                  <View className="gap-2">
                    {payments.map((payment) => (
                      <Card key={payment.id} padded={false} className="flex-row items-center justify-between px-4 py-3">
                        <ThemedText type="small">{t(`locations.paymentMethods.${payment.methode}`)}</ThemedText>
                        <ThemedText type="smallBold">{`${payment.montant.toLocaleString('fr-FR')} MAD`}</ThemedText>
                      </Card>
                    ))}
                  </View>
                )}
                <AddPaymentForm agencyId={rental.agencyId} rentalId={rental.id} />
              </View>
            </CollapsibleSection>
            ) : null}

            {rental.notes ? (
              <CollapsibleSection title={t('locations.notes')}>
                <ThemedText type="default">{rental.notes}</ThemedText>
              </CollapsibleSection>
            ) : null}
          </View>

          {contract ? (
            <Pressable onPress={() => router.push(`/contrats/${contract.id}`)} className="flex-row items-center justify-between rounded-2xl border border-border bg-card p-4">
              <ThemedText type="smallBold">{t('departure.dossier.list.documents')}</ThemedText>
              <ThemedText type="small" themeColor="textSecondary">›</ThemedText>
            </Pressable>
          ) : null}
          {rental.statut === 'en_cours' && contract ? (
            <Button variant="secondary" label={t('departure.dossier.newLink')} onPress={() => router.push({ pathname: '/depart/[id]/demarree', params: { id: rental.id } })} />
          ) : null}
          {canCancel ? (
            <Pressable onPress={handleCancel} className="items-center py-2"><ThemedText type="smallBold" style={{ color: Palette.error }}>{t('departure.dossier.cancel')}</ThemedText></Pressable>
          ) : null}
        </ScrollView>
      </SafeAreaView>
    </ThemedView>
  );
}
