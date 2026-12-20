import { Ionicons } from '@expo/vector-icons';
import { useState, type ReactNode } from 'react';
import { Redirect, router, useIsFocused, useLocalSearchParams } from 'expo-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ActivityIndicator, Alert, Linking, Pressable, ScrollView, Share, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Button } from '@/components/button';
import { Card } from '@/components/card';
import { ScreenHeader } from '@/components/screen-header';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Palette } from '@/constants/theme';
import { useAgencyDetails, useMyAgency, useMyProfile } from '@/features/agency/hooks';
import { issuePaymentReceipt } from '@/features/documents/receipts';
import type { Payment } from '@/features/payments/types';
import { endRentalNow } from '@/features/contracts/api';
import { isEarlyReturn } from '@/features/contracts/fees';
import { useContractForRental } from '@/features/contracts/hooks';
import { useCustomer } from '@/features/customers/hooks';
import { useDeposit } from '@/features/deposits/hooks';
import { toInspectionState, listDamageMapLines } from '@/features/departure/api';
import { departSteps, moneyVisibility } from '@/features/departure/flow';
import { useDepartInspection, useRetourInspection } from '@/features/departure/hooks';
import { HText } from '@/features/dashboard/home-ui';
import { useInspectionForRental, useInspectionPhotos } from '@/features/inspections/hooks';
import { AddPaymentForm } from '@/features/payments/add-payment-form';
import { usePaymentsForRental } from '@/features/payments/hooks';
import { RENTAL_CONFLICT_ERROR } from '@/features/rentals/api';
import { whatsappLink } from '@/features/rentals/booking/confirmation-message';
import { overlappingRentalIds } from '@/features/rentals/availability';
import { useRentalAccessories } from '@/features/rentals/accessories';
import { LateTicketScreen } from '@/features/rentals/late/late-ticket';
import { canAddVehiclePhoto } from '@/features/vehicles/fleet-card';
import { CardTitle, Card as FicheCard, ContractRow, FicheHeader, HistoryRow, MainActionCard, PaymentRow, PhotoThumb, QuickActions, TicketHero } from '@/features/rentals/fiche/fiche-ui';
import { canCancelRental, canExtendRental, dayStrip, fuelLabel, historyEvents, paidPercent, paymentState, pillOf, rentalToTicketRow, withAuthors } from '@/features/rentals/fiche/model';
import { canCancelDeparture, useDepartureCancellation } from '@/features/rentals/cancel-departure';
import { CancelDepartureModal } from '@/features/rentals/cancel-departure-modal';
import { useHistoryAuthors } from '@/features/rentals/fiche/authors';
import { useAvenants, useRentalDocuments } from '@/features/rentals/extension/hooks';
import { avenantStateKey } from '@/features/rentals/extension/model';
import { useCancelRental, useConfirmRental, useDepartureCheck, useDeparturePolicy, useRental, useVehicleRentals } from '@/features/rentals/hooks';
import { OverlapBadge, ReassignBadge } from '@/features/rentals/overlap-badge';
import { RentalAccessoriesSection } from '@/features/rentals/rental-accessories-section';
import { RentalDriversSection } from '@/features/rentals/rental-drivers-section';
import { RentalJourney } from '@/features/rentals/rental-journey';
import { dayOfRental, clockOf, kindOf, progressOf } from '@/features/rentals/tickets/model';
import { useNowTicker } from '@/features/rentals/tickets/hooks';
import { canValidateRetenue, returnSteps, usesNewReturnFlow } from '@/features/return/flow';
import { useSettlement } from '@/features/return/hooks';
import { useReturnRules } from '@/features/return/settings-hooks';
import { useVehicle } from '@/features/vehicles/hooks';
import { displayName } from '@/features/vehicles/detail/names';
import { useLanguage } from '@/i18n/use-language';
import { useRefreshOnFocus } from '@/hooks/use-refresh-on-focus';

/** La liste de contrôle n'a de sens que tant que le départ n'est pas enregistré. */
function rentalConfirmedId(rental: { id: string; statut: string } | null | undefined): string | undefined {
  return rental && (rental.statut === 'confirmee' || rental.statut === 'reservee') ? rental.id : undefined;
}

/** Dernière mise en demeure déposée et son numéro d'ordre (même numérotation que la page Documents). */
function latestNoticeOf(docs: { id: string; kind: string; createdAt: string }[]): { id: string; n: number } | null {
  const notices = docs.filter((d) => d.kind === 'notice');
  const last = notices[notices.length - 1];
  return last ? { id: last.id, n: notices.length } : null;
}

export default function LocationDetailScreen() {
  // Les onglets restent montés : on recharge ces données quand l'écran redevient visible (voir use-refresh-on-focus.ts).
  useRefreshOnFocus([['rentals'], ['vehicles'], ['payments'], ['deposits'], ['contracts']]);
  const { id, prolonger } = useLocalSearchParams<{ id: string; prolonger?: string }>();
  const { t, language } = useLanguage();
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
  const authors = useHistoryAuthors(rental?.id);
  const departureCancellation = useDepartureCancellation(rental?.id).data ?? null;
  const [cancelDepartureOpen, setCancelDepartureOpen] = useState(false);
  const avenantsQuery = useAvenants(rental?.id);
  const rentalDocs = useRentalDocuments(rental?.id);
  const avenants = avenantsQuery.data ?? [];
  const agencyQuery = useMyAgency();
  const agencyDetails = useAgencyDetails(agencyQuery.data?.agencyId);
  const myProfile = useMyProfile(agencyQuery.data?.agencyId);
  const departureCheck = useDepartureCheck(rentalConfirmedId(rental));
  const policyQuery = useDeparturePolicy(rental?.agencyId);
  const departInspection = useDepartInspection(rental?.id).data ?? null;
  const retourInspection = useRetourInspection(rental?.id).data ?? null;
  const cancelRental = useCancelRental();
  const confirmRental = useConfirmRental();

  const driversEditable = !!rental && canCancelRental(rental.statut);
  const canCancel = !!rental && canCancelRental(rental.statut);
  const canExtend = !!rental && canExtendRental(rental.statut);
  const departPhotos = useInspectionPhotos(departInspection && !departInspection.skipped ? departInspection.id : undefined).data ?? [];
  const damagesQuery = useQuery({ queryKey: ['depart-damage-lines', departInspection?.id, rental?.vehicleId], queryFn: () => listDamageMapLines(departInspection?.id as string, rental?.vehicleId as string), enabled: !!departInspection && !departInspection.skipped && !!rental });
  const accessories = useRentalAccessories(rental?.id).data ?? [];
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

  if (rental && prolonger === '1') return <Redirect href={{ pathname: '/locations/[id]/prolonger', params: { id: rental.id } }} />;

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

  const customerName = customer?.nomComplet ?? t('locations.tickets.unknownClient');
  const vehicleLabel = vehicle ? displayName(vehicle) : t('locations.unknownVehicle');
  const plate = vehicle?.immatriculation ?? '';
  // Le reçu de paiement est créé tout de suite, à l'enregistrement (échec silencieux : il sera recréé à l'ouverture dans Documents).
  const issueReceipt = (payment: Payment) => {
    const ctx = { agencyId: rental.agencyId, rentalId: rental.id, rentalNumero: rental.numero, customerName, vehicleLabel, plate, agencyName: agencyQuery.data?.agencyName ?? '', details: agencyDetails.data };
    issuePaymentReceipt(ctx, { id: payment.id, montant: payment.montant, methode: payment.methode, datePaiement: payment.datePaiement }, myProfile.data?.nomComplet?.split(' ')[0] ?? null)
      .then(() => queryClient.invalidateQueries({ queryKey: ['rentals', rental.id, 'documents'] }))
      .catch(() => undefined);
  };
  const ticketRow = rentalToTicketRow(rental, { customerName, customerPhone: customer?.telephone ?? null, vehicleLabel, plate });
  const kind = kindOf(ticketRow.displayStatus);
  const pill = pillOf(rental);
  if (kind === 'late') {
    return (
      <LateTicketScreen
        rental={rental} customer={customer ?? null} vehicleLabel={vehicleLabel} plate={plate}
        vehiclePhotoPath={vehicle?.photos?.[0]?.path ?? null} agencyName={agencyQuery.data?.agencyName ?? ''}
        canAddPhoto={canAddVehiclePhoto(role)} canCollect={visibility.collectNow} isOwner={role === 'owner'} canSeeTeam={role === 'owner' || role === 'manager'} agencyDetails={agencyDetails.data}
        contract={contract ? { id: contract.id, numero: contract.numero } : null}
        contractSignedAt={contract?.clientSignedAt ?? contract?.signedAt ?? null}
        latestNotice={latestNoticeOf(rentalDocs.data ?? [])}
        departure={{ exists: !!departInspection && !departInspection.skipped, km: rental.kmDepart ?? departInspection?.kilometrage ?? inspectionDepart?.kilometrage ?? null, fuelEighths: departInspection?.fuelEighths ?? null }}
        authors={authors.data ?? []}
        onBack={() => (router.canGoBack() ? router.back() : router.replace('/locations'))}
        onStartReturn={startReturn}
        returnFlow={rental.statut === 'en_cours' && usesNewReturnFlow(departInspection) ? { steps: retour.steps.map((s) => ({ key: s.key, label: t(`retour.steps.${s.key}`), status: s.status })), resume: retour.steps.some((s) => s.status === 'done') } : null}
        onExtend={() => router.push({ pathname: '/locations/[id]/prolonger', params: { id: rental.id } })}
        onPaymentRecorded={issueReceipt}
      />
    );
  }
  const locale = language === 'ar' ? 'ar' : 'fr-FR';
  const fmtDate = (iso: string) => new Date(iso).toLocaleDateString(locale, { day: 'numeric', month: 'short' });
  const fmtDateTime = (iso: string) => `${new Date(iso).toLocaleDateString(locale, { weekday: 'short', day: 'numeric', month: 'short' })} · ${new Date(iso).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}`;
  const money = (n: number) => `${Math.round(n).toLocaleString('fr-FR')} MAD`;
  const amountsVisible = rental.amountsVisible !== false;
  const contractSignedAt = contract?.clientSignedAt ?? contract?.signedAt ?? null;
  const startKm = rental.kmDepart ?? departInspection?.kilometrage ?? inspectionDepart?.kilometrage ?? null;
  const fuel = fuelLabel(departInspection?.fuelEighths, rental.carburantDepart);
  const phone = customer?.telephone ?? null;
  const share = () => void Share.share({ message: t('locations.fiche.shareMessage', { numero: rental.numero, customer: customerName, vehicle: vehicleLabel, from: fmtDate(rental.dateDebutPrevue), to: fmtDate(rental.dateFinPrevue) }) });

  const paid = rental.paidTotal ?? payments.filter((p) => p.statut === 'paye').reduce((sum, p) => sum + p.montant, 0);
  const total = rental.prixTotal ?? 0;
  const balance = rental.balanceDue ?? Math.max(0, total - paid);
  const events = withAuthors(historyEvents({
    createdAt: rental.createdAt,
    contractSignedAt,
    inspectionAt: departInspection && !departInspection.skipped && departInspection.etat === 'signee' ? inspectionDepart?.dateInspection ?? null : null,
    inspectionPhotos: departPhotos.length,
    departedAt: rental.dateDepartReel,
    kmDepart: startKm,
    returnedAt: rental.dateRetourReel,
    closedAt: rental.statut === 'terminee' ? rental.updatedAt : null,
    payments: payments.filter((p) => p.statut === 'paye').map((p) => ({ at: p.datePaiement, amount: amountsVisible ? p.montant : null })),
    cancelledAt: rental.statut === 'annulee' && !departureCancellation ? rental.updatedAt : null,
    avenants: avenants.map((a) => ({ numero: a.numero, extraDays: a.extraDays, mode: a.mode, agreedAt: a.agreedAt, signedAt: a.signedAt, by: a.createdByFirstName })),
  }), authors.data ?? []).map((e) => (e.key === 'departureCancelled' && departureCancellation ? { ...e, params: { motif: departureCancellation.motif } } : e));

  const newReturnFlow = usesNewReturnFlow(departInspection);
  const showMain = isDepartPhase || (rental.statut === 'en_cours' && newReturnFlow);
  const mainSteps = isDepartPhase ? depart.steps.map((s) => ({ key: s.key, label: t(`departure.steps.${s.key}`), status: s.status })) : retour.steps.map((s) => ({ key: s.key, label: t(`retour.steps.${s.key}`), status: s.status }));

  const ticketCard = (
    <LiveTicket
      row={ticketRow} pill={pill} kind={kind} focusedKey={rental.id}
      place={rental.lieuDepart ?? t('locations.fiche.agency')}
      infoRest={[
        startKm !== null && rental.statut !== 'en_attente_confirmation' && rental.statut !== 'confirmee' ? t('locations.fiche.info.kmStart', { km: startKm.toLocaleString('fr-FR') }) : null,
        fuel && rental.dateDepartReel ? t('locations.fiche.info.fuel', { level: fuel }) : null,
      ].filter(Boolean).join(' · ')}
      textClock={rental.statut === 'terminee' && rental.dateRetourReel ? t('locations.fiche.returnedOn', { date: fmtDate(rental.dateRetourReel) }) : rental.statut === 'annulee' ? t('locations.fiche.cancelled') : null}
      contractRow={contract ? (
        <ContractRow
          ok={!!contractSignedAt}
          title={t(contractSignedAt ? 'locations.fiche.contract.signed' : 'locations.fiche.contract.toSign', { numero: contract.numero })}
          sub={contractSignedAt ? t('locations.fiche.contract.signedOn', { date: fmtDateTime(contractSignedAt) }) : t('locations.fiche.contract.toSignHint')}
          onPress={() => router.push(`/contrats/${contract.id}`)}
        />
      ) : null}
    />
  );

  return (
    <ThemedView className="flex-1">
      <SafeAreaView className="w-full flex-1" edges={['top', 'left', 'right']}>
        <FicheHeader numero={rental.numero} onBack={() => (router.canGoBack() ? router.back() : router.replace('/locations'))} onShare={share} />

        <ScrollView contentContainerStyle={{ gap: 16, paddingHorizontal: 20, paddingTop: 12, paddingBottom: 40 }}>
          {overlappingRentalIds(vehicleRentalsQuery.data ?? []).has(rental.id) ? (
            <View className="gap-1 rounded-2xl border border-error/30 bg-error-soft p-4">
              <OverlapBadge />
              <ThemedText type="small" style={{ color: Palette.error }}>{t('locations.overlap.warning')}</ThemedText>
            </View>
          ) : null}

          {ticketCard}

          <QuickActions
            actions={[
              { key: 'call', label: t('locations.fiche.actions.call'), icon: 'call-outline', color: Palette.textPrimary, disabled: !phone, onPress: () => void Linking.openURL(`tel:${phone}`) },
              { key: 'wa', label: t('locations.fiche.actions.whatsapp'), icon: 'logo-whatsapp', color: Palette.success, disabled: !phone, onPress: () => void Linking.openURL(whatsappLink(phone, t('locations.tickets.whatsappMessage', { name: customerName, numero: rental.numero, vehicle: vehicleLabel }))) },
              { key: 'extend', label: t('locations.fiche.actions.extend'), icon: 'calendar-outline', color: Palette.primary, disabled: !canExtend, onPress: () => router.push({ pathname: '/locations/[id]/prolonger', params: { id: rental.id } }) },
              { key: 'docs', label: t('locations.fiche.actions.documents'), icon: 'document-text-outline', color: '#3B74C4', onPress: () => router.push({ pathname: '/locations/[id]/documents', params: { id: rental.id } }) },
            ]}
          />

          {rental.statut === 'en_attente_confirmation' ? (
            <View className="gap-3 rounded-3xl border border-border bg-card p-4">
              <ThemedText type="subtitle">{t('departure.dossier.confirmCard')}</ThemedText>
              <ThemedText type="small" themeColor="textSecondary">{t('departure.dossier.confirmCardNote')}</ThemedText>
              <Button label={t('locations.confirmAction')} onPress={handleConfirm} loading={confirmRental.isPending} />
            </View>
          ) : null}

          {showMain ? (
            <MainActionCard
              title={t(isDepartPhase ? 'departure.dossier.departTitle' : 'departure.dossier.returnTitle')}
              dateLabel={fmtDateTime(isDepartPhase ? rental.dateDebutPrevue : rental.dateFinPrevue)}
              steps={mainSteps}
              cta={isDepartPhase ? t(startedAlready ? 'departure.dossier.resumeDepart' : 'departure.dossier.start') : t(retour.steps.some((s) => s.status === 'done') ? 'retour.etat.resume' : 'departure.dossier.returnStart')}
              onPress={isDepartPhase ? startDepart : startReturn}
            />
          ) : null}
          {rental.statut === 'en_cours' && !newReturnFlow ? <RentalJourney {...journeyProps} /> : null}
          {rental.statut === 'terminee' ? <RentalJourney {...journeyProps} /> : null}
          {rental.statut === 'terminee' && amountsVisible && rental.cautionMontant > 0 && !settlement?.validatedAt && retourInspection?.version === 2 ? (
            <Button label={t('retour.retenue.validateAll')} onPress={() => router.push({ pathname: '/retour/[id]/retenue', params: { id: rental.id } })} />
          ) : null}
          {rental.statut === 'en_cours' && amountsVisible && rules?.lateMode === 'extend' ? (
            <Button variant="secondary" icon="logo-whatsapp" label={t('retour.rules.offerTitle')} onPress={() => void Linking.openURL(whatsappLink(customer?.telephone, t('retour.rules.offerWhatsapp', { customer: customer?.nomComplet ?? '', vehicle: vehicle ? displayName(vehicle) : '' })))} />
          ) : null}
          {rental.reassignReason === 'late_return' ? <Card className="gap-1"><ReassignBadge /><ThemedText type="small">{t('locations.reassign.body')}</ThemedText></Card> : null}

          {amountsVisible ? (
            <FicheCard>
              <CardTitle right={paymentState(paid, total) !== 'none' ? <View style={{ minHeight: 22, borderRadius: 11, backgroundColor: paymentState(paid, total) === 'paid' ? '#EAF6F0' : '#FFF6DB', paddingHorizontal: 9, justifyContent: 'center' }}><HText weight="bold" size={11} color={paymentState(paid, total) === 'paid' ? '#1A7F53' : '#7A5A00'}>{t(paymentState(paid, total) === 'paid' ? 'locations.fiche.payment.paid' : 'locations.fiche.payment.due')}</HText></View> : undefined}>{t('locations.fiche.payment.title')}</CardTitle>
              <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 6 }}>
                <HText font="display" weight="bold" size={30}>{Math.round(balance).toLocaleString('fr-FR')}</HText>
                <HText weight="semibold" size={14} color={Palette.textSecondary}>{t('locations.fiche.payment.onTotal', { total: Math.round(total).toLocaleString('fr-FR') })}</HText>
              </View>
              <View style={{ height: 6, borderRadius: 3, backgroundColor: '#EEF0F0', overflow: 'hidden', flexDirection: 'row' }}><View style={{ width: `${paidPercent(paid, total)}%`, backgroundColor: '#1A7F53', borderRadius: 3 }} /></View>
              <View>
                {rental.sousTotal ? <PaymentRow label={t('locations.fiche.payment.base', { count: rental.dureeJours ?? 1, price: Math.round(rental.prixJourApplique ?? 0).toLocaleString('fr-FR') })} value={money(rental.sousTotal)} /> : null}
                {accessories.filter((a) => a.lineTotal !== null).map((a) => <PaymentRow key={a.key} label={`${a.label ?? a.key}${a.quantity > 1 ? ` ×${a.quantity}` : ''}`} value={money(a.lineTotal ?? 0)} />)}
                {rental.fraisSupplementaires > 0 ? <PaymentRow label={rental.fraisLibelle || t('locations.fiche.payment.extras')} value={money(rental.fraisSupplementaires)} /> : null}
                {rental.remiseMontant > 0 ? <PaymentRow label={rental.remiseLibelle || t('locations.fiche.payment.discount')} value={`− ${money(rental.remiseMontant)}`} valueColor="#1A7F53" /> : null}
                {payments.filter((p) => p.statut === 'paye').map((p, i, all) => <PaymentRow key={p.id} label={t('locations.fiche.payment.paidOn', { date: fmtDate(p.datePaiement), method: t(`locations.paymentMethods.${p.methode}`) })} value={`− ${money(p.montant)}`} valueColor="#1A7F53" last={i === all.length - 1} />)}
              </View>
              {rental.statut !== 'annulee' ? <AddPaymentForm agencyId={rental.agencyId} rentalId={rental.id} onRecorded={issueReceipt} /> : null}
              {rental.cautionMontant > 0 ? (
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, borderRadius: 14, backgroundColor: Palette.surface, padding: 12 }}>
                  <Ionicons name="shield-outline" size={18} color={Palette.textPrimary} />
                  <View style={{ flex: 1 }}>
                    <HText weight="bold" size={13}>{t('locations.fiche.payment.deposit', { amount: Math.round(deposit?.montantBloque ?? rental.cautionMontant).toLocaleString('fr-FR') })}</HText>
                    <HText size={12} color={Palette.textSecondary}>{t('locations.fiche.payment.depositMode', { mode: t(`departure.signature.depositMode.${rental.cautionMode ?? 'carte'}`) })}</HText>
                  </View>
                </View>
              ) : null}
            </FicheCard>
          ) : rental.collectNow && rental.collectNow > 0 ? (
            <FicheCard>
              <CardTitle>{t('locations.fiche.payment.title')}</CardTitle>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' }}>
                <HText size={13} color={Palette.textSecondary}>{t('locations.fiche.payment.collectNow')}</HText>
                <HText font="display" weight="bold" size={24}>{t('locations.fiche.payment.collectNowValue', { amount: Math.round(rental.collectNow).toLocaleString('fr-FR') })}</HText>
              </View>
              <AddPaymentForm agencyId={rental.agencyId} rentalId={rental.id} onRecorded={issueReceipt} />
            </FicheCard>
          ) : null}

          <FicheCard>
            <CardTitle right={departInspection && !departInspection.skipped && departPhotos.length > 0 ? <HText size={12} color={Palette.textSecondary}>{t('locations.fiche.state.photos', { count: departPhotos.length, date: inspectionDepart ? fmtDateTime(inspectionDepart.dateInspection) : '—' })}</HText> : undefined}>{t('locations.fiche.state.title')}</CardTitle>
            {!departInspection ? <HText size={13} color={Palette.textSecondary}>{t('locations.fiche.state.pending')}</HText> : departInspection.skipped ? <HText size={13} color={Palette.textSecondary}>{t('locations.fiche.state.skipped')}</HText> : (
              <>
                {departPhotos.length > 0 ? (
                  <View style={{ flexDirection: 'row', gap: 6 }}>
                    {departPhotos.slice(0, 4).map((photo, i) => <PhotoThumb key={photo.id} path={photo.url} more={i === 3 && departPhotos.length > 4 ? departPhotos.length - 4 : undefined} />)}
                  </View>
                ) : null}
                {(damagesQuery.data ?? []).length === 0 ? <HText size={13} color={Palette.textSecondary}>{t('locations.fiche.state.none')}</HText> : (damagesQuery.data ?? []).slice(0, 4).map((d, i) => (
                  <View key={`${d.zone}-${i}`} style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                    <View style={{ width: 22, height: 22, borderRadius: 11, backgroundColor: '#FFF1EA', alignItems: 'center', justifyContent: 'center' }}><HText weight="bold" size={11} color="#B5481A">{String(i + 1)}</HText></View>
                    <HText size={13} style={{ flex: 1 }}>{`${t(`inspectionManual.types.${d.type}`)} (${t(`inspectionMap.gravite.${d.gravite}`)}) · ${t(`inspection.analysis.zonesLabel.${d.zone}`)}`}</HText>
                    <HText size={12} color={Palette.textSecondary}>{t('locations.fiche.state.already')}</HText>
                  </View>
                ))}
              </>
            )}
            {departInspection && !departInspection.skipped ? (
              <Pressable onPress={() => router.push({ pathname: '/locations/[id]/inspection-analyse', params: { id: rental.id, type: 'depart' } })} accessibilityRole="button" style={{ minHeight: 46, borderRadius: 15, borderWidth: 1, borderColor: Palette.border, alignItems: 'center', justifyContent: 'center' }}>
                <HText weight="bold" size={13}>{t('locations.fiche.state.full')}</HText>
              </Pressable>
            ) : null}
          </FicheCard>

          <FicheCard gap={10}>
            <CardTitle>{t('locations.fiche.people.title')}</CardTitle>
            <RentalDriversSection rental={rental} customer={customer ?? null} maxAdditional={policyQuery.data?.maxAdditionalDrivers} editable={driversEditable} />
            <RentalAccessoriesSection rental={rental} canSeePrices={amountsVisible} money={money} />
          </FicheCard>

          {avenants.length > 0 ? (
            <FicheCard gap={8}>
              <CardTitle>{t('locations.fiche.avenants.title')}</CardTitle>
              {avenants.map((a) => (
                <Pressable key={a.id} onPress={() => router.push({ pathname: '/locations/[id]/documents', params: { id: rental.id } })} accessibilityRole="button" style={{ minHeight: 44, justifyContent: 'center', gap: 2 }}>
                  <HText weight="semibold" size={14}>{t('locations.fiche.avenants.line', { numero: a.numero, days: a.extraDays, date: fmtDate(a.newEnd) })}</HText>
                  <HText size={12} color={a.status === 'accord_distance' ? '#7A5A00' : '#1A7F53'}>{t(`locations.fiche.avenants.${avenantStateKey(a)}`)}{a.amount !== null ? ` · ${money(a.amount)}` : ''}</HText>
                </Pressable>
              ))}
            </FicheCard>
          ) : null}

          <FicheCard gap={4}>
            <View style={{ paddingBottom: 10 }}><CardTitle right={<HText size={11} color={Palette.textSecondary}>{t('locations.fiche.history.serverTime')}</HText>}>{t('locations.fiche.history.title')}</CardTitle></View>
            {events.map((e, i) => (
              <HistoryRow key={`${e.key}-${e.at}-${i}`} title={t(`locations.fiche.history.${e.key}`, e.params)} detail={e.by ? `${fmtDateTime(e.at)} · ${t('locations.fiche.history.by', { name: e.by })}` : fmtDateTime(e.at)} first={i === 0} last={i === events.length - 1} />
            ))}
          </FicheCard>

          {rental.notes ? <Card><ThemedText type="small" themeColor="textSecondary">{rental.notes}</ThemedText></Card> : null}

          <View style={{ flexDirection: 'row', justifyContent: 'center', gap: 22, paddingVertical: 4 }}>
            {rental.statut === 'en_cours' ? (
              <Pressable onPress={startReturn} accessibilityRole="button" style={{ minHeight: 44, justifyContent: 'center' }}><HText weight="bold" size={13} color="#A3213D">{t('locations.fiche.footer.endEarly')}</HText></Pressable>
            ) : null}
            <Pressable
              onPress={() => router.push({ pathname: '/chat/[id]', params: { id: 'nouveau', draft: t('locations.fiche.reportDraft', { numero: rental.numero, customer: customerName, vehicle: vehicleLabel }) } })}
              accessibilityRole="button"
              style={{ minHeight: 44, justifyContent: 'center' }}
            >
              <HText weight="bold" size={13} color={Palette.textSecondary}>{t('locations.fiche.footer.report')}</HText>
            </Pressable>
            {canCancelDeparture(role, rental.statut) ? (
              <Pressable onPress={() => setCancelDepartureOpen(true)} accessibilityRole="button" style={{ minHeight: 44, justifyContent: 'center' }}><HText weight="bold" size={13} color="#A3213D">{t('locations.fiche.cancelDeparture.button')}</HText></Pressable>
            ) : null}
            {canCancel ? (
              <Pressable onPress={handleCancel} accessibilityRole="button" style={{ minHeight: 44, justifyContent: 'center' }}><HText weight="bold" size={13} color="#A3213D">{t('departure.dossier.cancel')}</HText></Pressable>
            ) : null}
          </View>
        </ScrollView>
        <CancelDepartureModal rentalId={rental.id} visible={cancelDepartureOpen} onClose={() => setCancelDepartureOpen(false)} />
      </SafeAreaView>
    </ThemedView>
  );
}

/** Billet avec compte à rebours en direct : seul ce bloc se redessine chaque seconde (pas toute la fiche). */
function LiveTicket({ row, pill, kind, focusedKey, place, infoRest, textClock, contractRow }: { row: ReturnType<typeof rentalToTicketRow>; pill: ReturnType<typeof pillOf>; kind: ReturnType<typeof kindOf>; focusedKey: string; place: string; infoRest: string; textClock: string | null; contractRow: ReactNode }) {
  const { t } = useLanguage();
  const focused = useIsFocused();
  const nowMs = useNowTicker(focused && (kind === 'late' || kind === 'today' || kind === 'run' || kind === 'next'), 1000);
  const clock = clockOf(row, nowMs);
  const day = kind === 'run' || kind === 'today' || kind === 'late' ? dayOfRental(row, nowMs) : null;
  const info = [day ? t('locations.fiche.info.day', { day: day.day, total: day.total }) : null, infoRest].filter(Boolean).join(' · ');
  const strip = kind === 'run' || kind === 'today' || kind === 'late' || kind === 'next' ? dayStrip(row.days, kind === 'next' ? null : dayOfRental(row, nowMs).day) : null;
  return (
    <TicketHero
      key={focusedKey}
      customerName={row.customerName ?? t('locations.tickets.unknownClient')} pill={pill} kind={kind}
      start={row.start} end={row.end} days={row.days} progress={progressOf(row, nowMs)}
      vehicleLabel={row.vehicleLabel} plate={row.plate} place={place}
      clock={textClock ? { mode: 'text', key: 'closedFile' } : clock} clockLabel={t(`locations.tickets.label.${kind}`)}
      clockText={textClock ?? (clock.mode === 'text' ? t(`locations.tickets.clock.${clock.key}`) : null)}
      strip={strip} info={info} contractRow={contractRow} nowMs={nowMs}
    />
  );
}
