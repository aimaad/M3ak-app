import * as Crypto from 'expo-crypto';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { useSigningLock } from '@/features/signatures/use-signing-lock';
import { ActivityIndicator, Pressable, ScrollView, Switch, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Button } from '@/components/form';
import { ThemedText } from '@/components/themed-text';
import { Brand, Palette } from '@/constants/theme';
import { AGENCY_ASSETS_BUCKET } from '@/features/agency/api';
import { useAgencyDetails, useMyAgency, useMyProfile } from '@/features/agency/hooks';
import { getContractForRental } from '@/features/contracts/api';
import { buildContractHtml } from '@/features/contracts/contract-pdf';
import { ContractViewer } from '@/features/contracts/contract-viewer';
import { useAdvanceRentalStart, useCreateContract, useMarkReadyToSign, useRecordDeparture, useReplaceContract, useSignContract } from '@/features/contracts/hooks';
import { buildSnapshotValues, departureSnapshotValues } from '@/features/contracts/snapshot';
import { useContractTemplate } from '@/features/contracts/template-hooks';
import type { Contract } from '@/features/contracts/types';
import { useCustomer } from '@/features/customers/hooks';
import { getDriverById } from '@/features/rentals/drivers-api';
import { listDamageMapLines, toInspectionState } from '@/features/departure/api';
import { conditionFromDamages, damageTexts, eighthsToPercent, inspectionStateValues, toLegacyAccessories } from '@/features/departure/contract';
import { equipmentName } from '@/features/return/flow';
import { getDepartureTariff } from '@/features/return/settings-api';
import { serializeDepartureTariff } from '@/features/return/tariff';
import { useInspectionEquipment } from '@/features/return/settings-hooks';
import { amountToCollect, defaultPayChoice, employeeCollectAmount, keysBlockReason, moneyVisibility, type PayChoice } from '@/features/departure/flow';
import { useDepartInspection, useDepositReceived, useSetDepositReceived, useSignInspection } from '@/features/departure/hooks';
import { WizardHeader } from '@/features/departure/wizard-header';
import { useDeposit } from '@/features/deposits/hooks';
import { useCreatePayment, usePaymentsForRental } from '@/features/payments/hooks';
import { useDepartureCheck, useDeparturePolicy, useRental, useRentalAdditionalDrivers } from '@/features/rentals/hooks';
import { useSignature } from '@/features/signatures/hooks';
import { buildSignature, isSignatureDrawn } from '@/features/signatures/signature';
import { SignaturePad } from '@/features/signatures/signature-pad';
import { loadImageForPdf } from '@/features/storage/api';
import { useVehicle } from '@/features/vehicles/hooks';
import { displayName } from '@/features/vehicles/detail/names';
import { useLanguage } from '@/i18n/use-language';
import { RentalGate } from '@/features/rentals/rental-gate';
import { useQuery } from '@tanstack/react-query';

const METHODS = ['especes', 'carte', 'virement', 'cheque'] as const;
type Method = (typeof METHODS)[number];
const money = (n: number) => `${n.toLocaleString('fr-FR')} MAD`;

/** Départ 3/3 : contrat rempli automatiquement, encaissement (selon le rôle), caution, signature du client, puis « Remettre les clés ». */
function DepartSignatureScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t } = useLanguage();
  const agencyQuery = useMyAgency();
  const agencyId = agencyQuery.data?.agencyId;
  const role = agencyQuery.data?.role ?? null;
  const { data: rental } = useRental(id);
  const { data: vehicle } = useVehicle(rental?.vehicleId);
  const { data: customer } = useCustomer(rental?.customerId);
  const { data: additionalDrivers } = useRentalAdditionalDrivers(rental?.id);
  const policy = useDeparturePolicy(rental?.agencyId).data;
  const check = useDepartureCheck(id).data;
  const inspectionQuery = useDepartInspection(id);
  const inspection = inspectionQuery.data ?? null;
  const inspectionState = toInspectionState(inspection);
  const detailsQuery = useAgencyDetails(agencyId);
  const profileQuery = useMyProfile(agencyId);
  const staffSignature = useSignature(profileQuery.data?.signaturePath).data ?? null;
  const template = useContractTemplate(agencyId).data?.template ?? null;
  const paymentsQuery = usePaymentsForRental(rental?.id);
  const deposit = useDeposit(rental?.id).data;
  const received = useDepositReceived(rental?.id).data?.received ?? false;
  const setReceived = useSetDepositReceived(id);
  const createPayment = useCreatePayment();
  const createContract = useCreateContract();
  const replaceContract = useReplaceContract();
  const markReady = useMarkReadyToSign();
  const signContract = useSignContract();
  const signInspection = useSignInspection(id);
  const recordDeparture = useRecordDeparture();

  const [paths, setPaths] = useState<string[]>([]);
  const [size, setSize] = useState({ width: 0, height: 0 });
  const [drawing, setDrawing] = useState(false);
  const [chosen, setChosen] = useState<PayChoice | null>(null);
  const [method, setMethod] = useState<Method>('especes');
  const [collected, setCollected] = useState(false);
  const [viewer, setViewer] = useState(false);
  const [html, setHtml] = useState<string | null>(null);
  const [reachedEnd, setReachedEnd] = useState(false);
  const [working, setWorking] = useState(false);
  const [preparing, setPreparing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [wrongDay, setWrongDay] = useState<string | null>(null);
  const advanceStart = useAdvanceRentalStart();

  const handlePad = useCallback((next: string[], nextSize: { width: number; height: number }) => { setPaths(next); setSize(nextSize); }, []);
  const handleDrawing = useCallback((v: boolean) => setDrawing(v), []);
  useSigningLock(drawing);
  const equipmentList = useInspectionEquipment(agencyId, rental?.id).data ?? [];
  const damagesQuery = useQuery({
    queryKey: ['depart-damage-lines', inspection?.id, rental?.vehicleId],
    queryFn: () => listDamageMapLines(inspection?.id as string, rental?.vehicleId as string),
    enabled: !!inspection && !!rental,
  });

  const visibility = moneyVisibility(role, policy?.employeesCanCollect ?? false);
  const isManager = visibility.figures;
  const paid = Math.max((paymentsQuery.data ?? []).filter((p) => p.statut === 'paye').reduce((sum, p) => sum + p.montant, 0), rental?.acomptePaye ?? 0);
  // Le propriétaire choisit (proposé d'office selon la règle de l'agence). L'employé n'a ni choix ni détail : un seul montant, celui que l'agence fait payer au départ.
  const rule = policy?.paymentAtDeparture ?? 'acompte';
  const choice: PayChoice = chosen ?? defaultPayChoice(rule);
  const money_ = rental ? { prixTotal: rental.prixTotal, acomptePrevu: rental.acomptePrevu, acomptePaye: paid } : null;
  const toCollect = !money_ ? 0 : isManager ? amountToCollect(choice, money_) : employeeCollectAmount(rule, money_);
  const collectNow = visibility.collectNow ? toCollect : 0;
  const clientDrawn = isSignatureDrawn(paths) && size.width > 0;
  const hasInspectionMap = inspectionState.kind !== 'skipped';
  const block = keysBlockReason({
    check, inspection: inspectionState, contractSigned: clientDrawn, inspectionSigned: clientDrawn || !hasInspectionMap, collectNow, collectedNow: collected || collectNow === 0,
  });
  const stampMissing = !!detailsQuery.data && !detailsQuery.data.stampPath && !detailsQuery.data.stampConfig;
  const logoMissing = !!detailsQuery.data && !detailsQuery.data.logoUrl;
  const staffMissing = !!profileQuery.data && !profileQuery.data.signaturePath;
  const prerequisite = stampMissing ? 'stamp' : logoMissing ? 'logo' : staffMissing || !staffSignature ? 'staff' : null;
  const canGive = block === null && !prerequisite && !working;
  const subtitle = [vehicle ? displayName(vehicle) : '', customer?.nomComplet ?? ''].filter(Boolean).join(' · ');

  const damageLabel = useCallback((zone: string, type: string, gravite: string) => `${t(`inspection.analysis.zonesLabel.${zone}`)} — ${t(`inspectionManual.types.${type}`)} (${t(`inspectionMap.gravite.${gravite}`)})`, [t]);

  /** Contrat à jour et prêt à signer : créé, ou remplacé si les données ont changé depuis (kilométrage, dommages, prix, dates). */
  async function ensureContract(): Promise<Contract> {
    if (!rental || !vehicle || !customer || !agencyId) throw new Error('not_ready');
    const lines = damagesQuery.data ?? [];
    const damages = damageTexts(lines, damageLabel);
    const km = inspection?.kilometrage ?? null;
    const fuel = eighthsToPercent(inspection?.fuelEighths);
    // Barème des dommages en vigueur, calculé et figé par le serveur : il est imprimé dans l'annexe « Tarifs en cas de dommage » et signé avec le contrat.
    const tariff = await getDepartureTariff(rental.id).catch(() => null);
    let principalName: string | null = null;
    if (rental.driverId) principalName = (await getDriverById(rental.driverId).catch(() => null))?.nomComplet ?? null;
    const snapshotValues = {
      ...buildSnapshotValues(customer, additionalDrivers ?? []),
      ...(tariff ? { tarif_dommages_depart: serializeDepartureTariff(tariff) } : {}),
      ...departureSnapshotValues({ km, carburant: fuel, damages, written: '', zones: lines.map((l) => l.zone) }),
      // Ce que l'inspection a constaté : le client le signe avec le contrat ; le retour s'y appuie (équipement manquant, propreté, odeur).
      ...inspectionStateValues({ equipment: inspection?.equipment, labels: Object.fromEntries(equipmentList.map((item) => [item.key, equipmentName(item, t) + (item.quantity > 1 ? ` × ${item.quantity}` : '')])), cleanlinessInterior: inspection?.cleanlinessInterior, cleanlinessExterior: inspection?.cleanlinessExterior, smokeOdor: inspection?.smokeOdor }),
    };
    const payload = {
      agencyId,
      input: { rentalId: rental.id, conditionsParticulieres: null, notes: null },
      snapshot: {
        customerNom: customer.nomComplet, customerTelephone: customer.telephone, customerCin: customer.cinOuPasseport, driverNom: principalName,
        autresConducteurs: (additionalDrivers ?? []).map((d) => d.nomComplet), vehicleImmatriculation: vehicle.immatriculation, vehicleMarque: vehicle.marque, vehicleModele: vehicle.modele,
        dateDebutPrevue: rental.dateDebutPrevue, dateFinPrevue: rental.dateFinPrevue, prixTotal: rental.prixTotal, cautionMontant: rental.cautionMontant,
        snapshotValues,
        departure: { etatDepart: conditionFromDamages(lines), accessoiresDepart: toLegacyAccessories(inspection?.equipment), observationsDepart: null },
      },
    };
    let contract = (await getContractForRental(rental.id)) ?? null;
    if (contract && ['signe', 'en_cours', 'cloture'].includes(contract.statut)) return contract;
    const same = !!contract && contract.prixTotal === rental.prixTotal && contract.cautionMontant === rental.cautionMontant && contract.dateDebutPrevue === rental.dateDebutPrevue && contract.dateFinPrevue === rental.dateFinPrevue
      && (contract.snapshotValues?.km_depart ?? '') === (snapshotValues.km_depart ?? '') && (contract.snapshotValues?.dommages_depart ?? '') === (snapshotValues.dommages_depart ?? '') && (contract.snapshotValues?.carburant_depart ?? '') === (snapshotValues.carburant_depart ?? '')
      && (contract.snapshotValues?.equipements_depart ?? '') === (snapshotValues.equipements_depart ?? '') && (contract.snapshotValues?.proprete_depart ?? '') === (snapshotValues.proprete_depart ?? '') && (contract.snapshotValues?.dommages_zones_depart ?? '') === (snapshotValues.dommages_zones_depart ?? '') && (contract.snapshotValues?.odeur_tabac_depart ?? '') === (snapshotValues.odeur_tabac_depart ?? '') && (contract.snapshotValues?.tarif_dommages_depart ?? '') === (snapshotValues.tarif_dommages_depart ?? '');
    if (!contract || !same) {
      contract = contract ? await replaceContract.mutateAsync({ ...payload, oldContractId: contract.id }) : await createContract.mutateAsync(payload);
    }
    if (contract.statut === 'preparation') contract = await markReady.mutateAsync(contract.id);
    return contract;
  }

  async function openPreview() {
    setPreparing(true);
    setError(null);
    try {
      const contract = await ensureContract();
      const logoDataUri = await loadImageForPdf(AGENCY_ASSETS_BUCKET, detailsQuery.data?.logoUrl).catch(() => null);
      const info = { nom: detailsQuery.data?.nom ?? agencyQuery.data?.agencyName ?? '', raisonSociale: detailsQuery.data?.raisonSociale, adresse: detailsQuery.data?.adresse, ville: detailsQuery.data?.ville, telephone: detailsQuery.data?.telephone, email: detailsQuery.data?.email };
      setHtml(buildContractHtml(contract, info, { logoDataUri }, template));
      setViewer(true);
    } catch {
      setError(t('departure.signature.errors.generic'));
    } finally {
      setPreparing(false);
    }
  }

  async function recordPayment() {
    if (!rental || !agencyId || toCollect <= 0) return;
    try {
      await createPayment.mutateAsync({ agencyId, rentalId: rental.id, input: { montant: toCollect, methode: method } });
      setCollected(true);
    } catch {
      setError(t('departure.signature.collectError'));
    }
  }

  async function giveKeys() {
    if (!canGive || !rental || !agencyId || !vehicle || !staffSignature) return;
    setWorking(true);
    setError(null);
    try {
      const contract = await ensureContract();
      const clientSignature = buildSignature(paths, size.width, size.height);
      let signed = contract;
      if (contract.statut === 'pret_a_signer') {
        signed = await signContract.mutateAsync({ contract: { id: contract.id, agencyId }, clientSignature, agencySignature: staffSignature, terms: template });
      }
      // Le client signe AUSSI la carte des dommages : même signature, empreinte SHA-256 enregistrée par le serveur avec l'heure.
      if (inspection && inspection.version === 2 && !inspection.skipped && inspection.etat === 'analysee') {
        const sha256 = await Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, JSON.stringify(clientSignature));
        if (!signed.clientSignaturePath) throw new Error('signature_invalid');
        await signInspection.mutateAsync({ inspectionId: inspection.id, path: signed.clientSignaturePath, sha256 });
      }
      await recordDeparture.mutateAsync({
        rentalId: rental.id, contractId: signed.id, kmDepart: inspection?.kilometrage ?? vehicle.kilometrage, carburantDepart: eighthsToPercent(inspection?.fuelEighths),
        input: { etatDepart: conditionFromDamages(damagesQuery.data ?? []), accessoiresDepart: toLegacyAccessories(inspection?.equipment), observationsDepart: null },
      });
      router.replace({ pathname: '/depart/[id]/demarree', params: { id } });
    } catch (e) {
      const raw = e instanceof Error ? e.message : JSON.stringify(e);
      const day = /departure_wrong_day: (\d{4}-\d{2}-\d{2})/.exec(raw)?.[1] ?? null;
      setWrongDay(day);
      if (day) { setError(t('departure.signature.errors.wrongDay', { date: day.split('-').reverse().join('/') })); return; }
      setError(t(/stamp_required/.test(raw) ? 'departure.signature.errors.stamp' : /logo_required/.test(raw) ? 'departure.signature.errors.logo' : /departure_inspection_required|inspection_not_signable/.test(raw) ? 'departure.signature.errors.inspection' : 'departure.signature.errors.generic'));
    } finally {
      setWorking(false);
    }
  }

  const title = isManager ? t('departure.signature.titleOwner') : t('departure.signature.titleEmployee');
  const reasonText = block ? t(`departure.signature.blocked.${block === 'caution' ? 'payment' : block}`) : prerequisite ? t(`departure.signature.errors.${prerequisite}`) : null;

  if (!rental || !vehicle || !customer || !policy) return <SafeAreaView className="flex-1 items-center justify-center bg-background"><ActivityIndicator color={Palette.primary} /></SafeAreaView>;

  return (
    <SafeAreaView className="flex-1 bg-background" edges={['top', 'left', 'right', 'bottom']}>
      {/* Écran de signature : le glissement depuis le bord (retour) est désactivé, pour ne pas quitter l'écran en signant. Le bouton retour de l'en-tête reste disponible. */}
      <Stack.Screen options={{ gestureEnabled: false }} />
      <WizardHeader current="signature" subtitle={subtitle} />
      <ScrollView contentContainerStyle={{ gap: 14, padding: 20, paddingBottom: 170 }} scrollEnabled={!drawing} keyboardShouldPersistTaps="handled">
        <ThemedText type="subtitle">{title}</ThemedText>

        <Pressable onPress={openPreview} className="flex-row items-center gap-3 rounded-3xl border border-border bg-card p-3">
          <View className="h-12 w-10 items-center justify-center rounded-lg border border-border bg-background"><ThemedText>📄</ThemedText></View>
          <View className="flex-1">
            <ThemedText type="smallBold">{t('departure.signature.contract')}</ThemedText>
            <ThemedText type="small" themeColor="textSecondary">{t('departure.signature.contractNote')}</ThemedText>
          </View>
          {preparing ? <ActivityIndicator color={Palette.primary} /> : <ThemedText type="smallBold" themeColor="primary">{t('departure.signature.preview')}</ThemedText>}
        </Pressable>

        {visibility.collectNow ? (
          <View className="gap-3 rounded-3xl border border-border bg-card p-4">
            <View className="flex-row items-baseline justify-between">
              <ThemedText type="small" themeColor="textSecondary">{t('departure.signature.collectNow')}</ThemedText>
              <ThemedText type="subtitle" themeColor="primary">{money(toCollect)}</ThemedText>
            </View>
            {isManager ? (
              <View className="flex-row gap-1 rounded-2xl p-1" style={{ backgroundColor: Palette.border }}>
                {(['tout', 'acompte', 'plus_tard'] as const).map((c) => (
                  <Pressable key={c} onPress={() => { setChosen(c); setCollected(false); }} accessibilityRole="radio" accessibilityState={{ checked: choice === c }} className="flex-1 items-center rounded-xl py-2.5" style={choice === c ? { backgroundColor: '#fff' } : undefined}>
                    <ThemedText type="small" style={{ fontWeight: choice === c ? '700' : '500' }}>{t(`departure.signature.pay.${c}`)}</ThemedText>
                  </Pressable>
                ))}
              </View>
            ) : null}
            {toCollect > 0 ? (
              <>
                <View className="flex-row gap-2">
                  {METHODS.map((m) => (
                    <Pressable key={m} onPress={() => setMethod(m)} className="flex-1 items-center rounded-full border py-2" style={{ borderColor: method === m ? Brand.graphite : Palette.border, backgroundColor: method === m ? Brand.graphite : '#fff' }}>
                      <ThemedText type="small" style={{ color: method === m ? '#fff' : undefined, fontSize: 12 }}>{t(`departure.signature.methods.${m}`)}</ThemedText>
                    </Pressable>
                  ))}
                </View>
                <Button variant="secondary" label={collected ? t('departure.signature.collected') : t('departure.signature.record', { amount: money(toCollect) })} disabled={collected} loading={createPayment.isPending} onPress={recordPayment} />
              </>
            ) : null}
            <View style={{ height: 1, backgroundColor: Palette.border }} />
            <DepositRow label={visibility.depositAmount ? t('departure.signature.deposit', { amount: money(deposit?.montantBloque ?? rental.cautionMontant), mode: t(`departure.signature.depositMode.${rental.cautionMode ?? 'carte'}`) }) : t('departure.signature.depositReceived')} sub={visibility.depositAmount ? undefined : t('departure.signature.depositManaged')} value={received} onChange={(v) => setReceived.mutate(v)} />
          </View>
        ) : (
          <View className="rounded-3xl border border-border bg-card p-4">
            <DepositRow label={t('departure.signature.depositReceived')} sub={t('departure.signature.depositManaged')} value={received} onChange={(v) => setReceived.mutate(v)} />
          </View>
        )}

        <View className="gap-2">
          <ThemedText type="smallBold">{t('departure.signature.clientSignature')}</ThemedText>
          <ThemedText type="small" themeColor="textSecondary">{hasInspectionMap ? t('departure.signature.signsBoth') : t('departure.signature.signsContractOnly')}</ThemedText>
          <View style={{ height: 170 }}>
            <SignaturePad height={170} clearLabel={t('departure.signature.clear')} placeholder={t('departure.signature.approved', { name: customer.nomComplet })} onChange={handlePad} onDrawingChange={handleDrawing} />
          </View>
          <ThemedText type="small" themeColor="textSecondary">{t('departure.signature.approved', { name: customer.nomComplet })}</ThemedText>
        </View>
        {error ? <ThemedText type="small" style={{ color: Palette.error }}>{error}</ThemedText> : null}
        {wrongDay ? (
          <View className="gap-2">
            <ThemedText type="small" themeColor="textSecondary">{t('departure.signature.advanceStartNote')}</ThemedText>
            <Button
              label={t('departure.signature.advanceStart')}
              variant="secondary"
              loading={advanceStart.isPending}
              onPress={() => advanceStart.mutate(rental!.id, { onSuccess: () => { setWrongDay(null); setError(null); }, onError: () => setError(t('departure.signature.errors.generic')) })}
            />
          </View>
        ) : null}
      </ScrollView>

      <View className="absolute bottom-0 left-0 right-0 gap-2 border-t border-border bg-background px-4 pb-6 pt-3">
        {reasonText && !canGive && !working ? <ThemedText type="small" className="text-center" themeColor="textSecondary">{reasonText}</ThemedText> : null}
        <Button icon="key-outline" label={t('departure.signature.giveKeys')} loadingLabel={t('departure.signature.working')} loading={working} disabled={!canGive} onPress={giveKeys} />
      </View>
      <ContractViewer visible={viewer} html={html} reachedEnd={reachedEnd} onReachEnd={() => setReachedEnd(true)} onClose={() => setViewer(false)} />
    </SafeAreaView>
  );
}

function DepositRow({ label, sub, value, onChange }: { label: string; sub?: string; value: boolean; onChange: (v: boolean) => void }) {
  return (
    <View className="flex-row items-center gap-3">
      <View className="flex-1">
        <ThemedText type="smallBold">{label}</ThemedText>
        {sub ? <ThemedText type="small" themeColor="textSecondary">{sub}</ThemedText> : null}
      </View>
      <Switch value={value} onValueChange={onChange} trackColor={{ true: Brand.orange, false: '#C9CDCE' }} accessibilityLabel={label} />
    </View>
  );
}

/** Écran du parcours : n'est montré que pour une location dans le bon état (sinon retour à la fiche de la location). */
export default function Route() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return (
    <RentalGate id={id} allowed={['confirmee', 'reservee', 'en_cours']}>
      <DepartSignatureScreen />
    </RentalGate>
  );
}
