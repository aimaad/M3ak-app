import * as Sharing from 'expo-sharing';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, Alert, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Button } from '@/components/button';
import { Card } from '@/components/card';
import { ScreenHeader } from '@/components/screen-header';
import { useUndo } from '@/components/undo-toast';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { useAgencyDetails, useAgencyMembers, useMyAgency } from '@/features/agency/hooks';
import { useContractTemplate } from '@/features/contracts/template-hooks';
import { assertContractIsComplete, buildContractHtml, generateContractPdf } from '@/features/contracts/contract-pdf';
import { canPrintInBrowser, printHtmlInBrowser } from '@/lib/print-html';
import { BlackButton, ContractHeader, ContractTicket, PAGE_BG, SignaturesCard } from '@/features/contracts/detail/contract-ticket';
import { useCancelContract, useContract, useMarkReadyToSign, useUploadContractPdf } from '@/features/contracts/hooks';
import { usePaymentsForRental } from '@/features/payments/hooks';
import { useRental } from '@/features/rentals/hooks';
import { useVehicle } from '@/features/vehicles/hooks';
import { AGENCY_ASSETS_BUCKET } from '@/features/agency/api';
import { CONTRACT_PDFS_BUCKET } from '@/features/contracts/api';
import { storedPdfIsCurrent } from '@/features/contracts/stored-pdf';
import { downloadToCache, loadImageForPdf } from '@/features/storage/api';
import { loadSignature } from '@/features/signatures/api';
import { useSignature } from '@/features/signatures/hooks';
import { SignatureView } from '@/features/signatures/signature-pad';
import { useLanguage } from '@/i18n/use-language';
import { friendlyErrorKey } from '@/lib/user-errors';
import { Palette } from '@/constants/theme';
import { safeBack } from '@/lib/navigation';

export default function ContratDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t } = useLanguage();
  const agencyQuery = useMyAgency();
  const { data: contract, isLoading, isError } = useContract(id);
  const { data: rental } = useRental(contract?.rentalId);
  const detailsQuery = useAgencyDetails(agencyQuery.data?.agencyId);
  const templateQuery = useContractTemplate(agencyQuery.data?.agencyId);
  const paymentsQuery = usePaymentsForRental(contract?.rentalId);
  const membersQuery = useAgencyMembers(agencyQuery.data?.agencyId);
  const clientSignature = useSignature(contract?.clientSignaturePath);
  const agencySignature = useSignature(contract?.agencySignaturePath);
  const markReadyToSign = useMarkReadyToSign();
  const cancelContract = useCancelContract();
  const uploadPdf = useUploadContractPdf();
  const [isGeneratingPdf, setIsGeneratingPdf] = useState(false);
  const { showUndo } = useUndo();
  const vehicle = useVehicle(rental?.vehicleId).data;
  // Échec de génération : un toast court, rien d'autre sur la page.
  const setPdfError = (message: string | null) => { if (message) showUndo({ message, actionLabel: t('common.close'), onUndo: () => undefined, durationMs: 5000 }); };

  /** PDF déjà généré et à jour : on l'affiche, sans le refaire. Si le téléchargement échoue, on le régénère. */
  async function handleOpenPdf() {
    if (!contract?.pdfPath) return;
    setPdfError(null);
    setIsGeneratingPdf(true);
    try {
      const uri = await downloadToCache(CONTRACT_PDFS_BUCKET, contract.pdfPath, `contrat-${contract.numero}.pdf`);
      if (uri && (await Sharing.isAvailableAsync())) {
        await Sharing.shareAsync(uri, { mimeType: 'application/pdf', UTI: 'com.adobe.pdf' });
        setIsGeneratingPdf(false);
        return;
      }
    } catch {
      // on retombe sur la génération ci-dessous
    }
    setIsGeneratingPdf(false);
    await handleGeneratePdf();
  }

  async function handleGeneratePdf() {
    if (!contract || !agencyQuery.data) return;
    setPdfError(null);
    setIsGeneratingPdf(true);
    try {
      const details = detailsQuery.data;
      const signer = membersQuery.data?.find((member) => member.userId === contract.signedBy);
      const [client, agency, stampDataUri, logoDataUri] = await Promise.all([
        loadSignature(contract.clientSignaturePath),
        loadSignature(contract.agencySignaturePath),
        loadImageForPdf(AGENCY_ASSETS_BUCKET, details?.stampPath).catch(() => null),
        loadImageForPdf(AGENCY_ASSETS_BUCKET, details?.logoUrl).catch(() => null),
      ]);
      // Le logo est obligatoire sur le contrat : on ne génère jamais un PDF sans lui en silence.
      if (!details?.logoUrl) {
        setPdfError(t('contract.logoMissingPdf'));
        return;
      }
      if (!logoDataUri) {
        setPdfError(t('contract.logoLoadError'));
        return;
      }
      const agencyInfo = {
        nom: details?.nom ?? agencyQuery.data.agencyName,
        raisonSociale: details?.raisonSociale,
        adresse: details?.adresse,
        ville: details?.ville ?? agencyQuery.data.agencyCity,
        telephone: details?.telephone,
        email: details?.email,
      };
      const signatures = { client, agency, stampDataUri, stampConfig: details?.stampConfig ?? null, logoDataUri, agencySignerName: signer?.nomComplet ?? null };
      const extras = {
        payments: paymentsQuery.data,
        kmDepart: rental?.kmDepart,
        kmRetour: rental?.kmRetour,
        carburantDepart: rental?.carburantDepart,
      };
      // Sur le web (PC de l'agence) : boîte d'impression du navigateur, sans créer de fichier ni l'envoyer.
      if (canPrintInBrowser) {
        const missing = assertContractIsComplete(contract, agencyInfo.nom);
        if (missing.length > 0) throw new Error(`Informations manquantes pour générer le contrat : ${missing.join(', ')}`);
        await printHtmlInBrowser(buildContractHtml(contract, agencyInfo, signatures, templateQuery.data?.template, extras));
        return;
      }
      const localUri = await generateContractPdf(contract, agencyInfo, signatures, templateQuery.data?.template, extras);
      await uploadPdf.mutateAsync({ agencyId: contract.agencyId, contractId: contract.id, localUri });
      if (await Sharing.isAvailableAsync()) {
        await Sharing.shareAsync(localUri, { mimeType: 'application/pdf', UTI: 'com.adobe.pdf' });
      }
    } catch (error) {
      setPdfError(t(friendlyErrorKey(error, 'contract.pdfError')));
    } finally {
      setIsGeneratingPdf(false);
    }
  }

  function handleCancel() {
    if (!contract) return;
    Alert.alert(t('contract.cancelAction'), undefined, [
      { text: t('common.cancel'), style: 'cancel' },
      {
        text: t('contract.cancelAction'),
        style: 'destructive',
        onPress: () => cancelContract.mutate(contract.id),
      },
    ]);
  }

  if (isLoading || isError || !contract) {
    return (
      <ThemedView className="flex-1">
        <SafeAreaView className="w-full flex-1" edges={['top', 'left', 'right']}>
          <ScreenHeader title={t('contract.detailsTitle')} showBack />
          <View className="flex-1 items-center justify-center px-8">
            {isLoading ? (
              <ActivityIndicator color={Palette.primary} />
            ) : (
              <ThemedText type="default" themeColor="textSecondary" className="text-center">
                {isError ? t('contract.loadError') : t('contract.notFound')}
              </ThemedText>
            )}
          </View>
        </SafeAreaView>
      </ThemedView>
    );
  }

  const hasCurrentPdf = storedPdfIsCurrent(contract);
  const canMarkReady = contract.statut === 'preparation';
  const canSign = contract.statut === 'pret_a_signer';
  const canStartRental = !!rental && (rental.statut === 'confirmee' || rental.statut === 'reservee');
  const canCancel = contract.statut === 'preparation' || contract.statut === 'pret_a_signer' || contract.statut === 'signe';

  return (
    <ThemedView className="flex-1" style={{ backgroundColor: PAGE_BG }}>
      <SafeAreaView className="w-full flex-1" edges={['top', 'left', 'right']}>
        <ContractHeader numero={contract.numero} status={contract.statut} onBack={() => safeBack('/locations')} />

        <ScrollView contentContainerStyle={{ gap: 16, paddingBottom: 40 }}>
          <ContractTicket
            photoPath={vehicle?.photos?.[0]?.path ?? null} vehicleName={`${contract.vehicleMarque} ${contract.vehicleModele}`} plate={contract.vehicleImmatriculation}
            customerName={contract.customerNom} start={contract.dateDebutPrevue} end={contract.dateFinPrevue}
            days={rental?.dureeJours ?? Math.max(1, Math.ceil((new Date(contract.dateFinPrevue).getTime() - new Date(contract.dateDebutPrevue).getTime()) / 86400000))}
            total={contract.prixTotal} caution={contract.cautionMontant} showAmounts={contract.amountsVisible !== false}
          />
          {contract.driverNom || contract.autresConducteurs.length > 0 ? (
            <Card className="mx-4 gap-1">
              {contract.driverNom ? <ThemedText type="small">{`${t('locations.driver')} : ${contract.driverNom}`}</ThemedText> : null}
              {contract.autresConducteurs.length > 0 ? <ThemedText type="small">{`${t('contract.additionalDrivers')} : ${contract.autresConducteurs.join(', ')}`}</ThemedText> : null}
            </Card>
          ) : null}

          {contract.conditionsParticulieres ? (
            <View className="gap-2 px-4">
              <ThemedText type="smallBold">{t('contract.fields.conditionsParticulieres')}</ThemedText>
              <Card>
                <ThemedText type="default">{contract.conditionsParticulieres}</ThemedText>
              </Card>
            </View>
          ) : null}

          {contract.clientSignaturePath ? (
            <SignaturesCard
              signedLine={contract.signedAt ? t('contract.detail.signedAt', { date: new Date(contract.signedAt).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' }), time: new Date(contract.signedAt).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }) }) : null}
              clientName={contract.customerNom} agencyName={agencyQuery.data?.agencyName ?? ''}
              client={clientSignature.data ? <SignatureView signature={clientSignature.data} height={70} /> : <ActivityIndicator color={Palette.primary} />}
              agency={contract.agencySignaturePath ? (agencySignature.data ? <SignatureView signature={agencySignature.data} height={70} /> : <ActivityIndicator color={Palette.primary} />) : null}
            />
          ) : null}

          <View className="gap-2 px-4">
            {canMarkReady ? (
              <Button
                label={t('contract.markReadyAction')}
                onPress={() => markReadyToSign.mutate(contract.id)}
                disabled={markReadyToSign.isPending}
                loading={markReadyToSign.isPending}
              />
            ) : null}
            {canSign ? (
              <Button
                label={t('contract.sign.start')}
                onPress={() => router.push({ pathname: '/contrats/[id]/signer', params: { id: contract.id } })}
              />
            ) : null}
            {contract.statut === 'signe' && rental ? (
              <>
                {canStartRental ? (
                  <>
                    <ThemedText type="small" themeColor="textSecondary">
                      {t('contract.startHint')}
                    </ThemedText>
                    <Button
                      label={t('locations.startAction')}
                      // Le départ se fait dans le nouveau parcours (documents, état, signature) : la fiche de la location propose toujours la bonne étape.
                      onPress={() => router.push({ pathname: '/locations/[id]', params: { id: rental.id } })}
                    />
                  </>
                ) : null}
                <Button
                  label={t('contract.continueRental')}
                  variant={canStartRental ? 'secondary' : 'primary'}
                  onPress={() => router.push({ pathname: '/locations/[id]', params: { id: rental.id } })}
                />
              </>
            ) : null}

            {contract.amountsVisible === false ? (
              <ThemedText type="small" themeColor="textSecondary">{t('contract.amountsHidden')}</ThemedText>
            ) : null}
            {contract.amountsVisible === false ? null : (
              <View style={{ marginHorizontal: -16 }}>
                <BlackButton
                  label={canPrintInBrowser ? t('contract.print') : hasCurrentPdf ? t('contract.viewPdf') : contract.pdfPath ? t('contract.regeneratePdf') : t('contract.generatePdf')}
                  onPress={hasCurrentPdf && !canPrintInBrowser ? handleOpenPdf : handleGeneratePdf} busy={isGeneratingPdf}
                />
              </View>
            )}

            {canMarkReady || canSign ? (
              <Button
                label={t('contract.editAction')}
                variant="secondary"
                onPress={() => router.push({ pathname: '/contrats/nouveau', params: { rentalId: contract.rentalId, replace: contract.id } })}
              />
            ) : null}

            {canCancel ? <Button label={t('contract.cancelAction')} variant="danger" onPress={handleCancel} /> : null}
          </View>
        </ScrollView>
      </SafeAreaView>
    </ThemedView>
  );
}
