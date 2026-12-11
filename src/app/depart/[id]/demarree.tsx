import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, Linking, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Button } from '@/components/form';
import { ThemedText } from '@/components/themed-text';
import { Palette } from '@/constants/theme';
import { useAgencyDetails, useAgencyMembers, useMyAgency } from '@/features/agency/hooks';
import { buildAndUploadContractPdf } from '@/features/contracts/pdf-flow';
import { useContractForRental, useUploadContractPdf } from '@/features/contracts/hooks';
import { useContractTemplate } from '@/features/contracts/template-hooks';
import { useCustomer } from '@/features/customers/hooks';
import { toInspectionState } from '@/features/departure/api';
import { useDepartInspection } from '@/features/departure/hooks';
import { createContractLink, shareErrorKey } from '@/features/departure/share';
import { usePaymentsForRental } from '@/features/payments/hooks';
import { whatsappLink } from '@/features/rentals/booking/confirmation-message';
import { useRental } from '@/features/rentals/hooks';
import { useVehicle } from '@/features/vehicles/hooks';
import { displayName } from '@/features/vehicles/detail/names';
import { useLanguage } from '@/i18n/use-language';
import { RentalGate } from '@/features/rentals/rental-gate';

/** Location démarrée : « Bonne route ! », le retour prévu, l'état signé, et l'envoi du contrat au client par WhatsApp (lien valable 48 heures). */
function DepartStartedScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t, language } = useLanguage();
  const agencyQuery = useMyAgency();
  const agencyId = agencyQuery.data?.agencyId;
  const { data: rental } = useRental(id);
  const { data: vehicle } = useVehicle(rental?.vehicleId);
  const { data: customer } = useCustomer(rental?.customerId);
  const contractQuery = useContractForRental(id);
  const contract = contractQuery.data ?? null;
  const detailsQuery = useAgencyDetails(agencyId);
  const templateQuery = useContractTemplate(agencyId);
  const membersQuery = useAgencyMembers(agencyId);
  const paymentsQuery = usePaymentsForRental(id);
  const uploadPdf = useUploadContractPdf();
  const inspection = useDepartInspection(id).data ?? null;
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [now] = useState(() => Date.now());

  const locale = language === 'ar' ? 'ar' : 'fr-FR';
  const end = rental ? new Date(rental.dateFinPrevue) : null;
  const days = end ? Math.max(0, Math.ceil((end.getTime() - now) / 86_400_000)) : 0;
  const state = toInspectionState(inspection);
  const vehicleLabel = vehicle ? displayName(vehicle) : '';
  const fuelEighths = inspection?.fuelEighths ?? null;

  async function ensurePdf() {
    if (!contract || !agencyQuery.data) throw new Error('not_ready');
    const signer = membersQuery.data?.find((member) => member.userId === contract.signedBy);
    // Le PDF est normalement déjà fait à la signature (mode client). Sinon on ne le fabrique ici que si le contrat est complet (montants visibles).
    await buildAndUploadContractPdf({
      contract, details: detailsQuery.data, agencyName: agencyQuery.data.agencyName, agencyCity: agencyQuery.data.agencyCity, signerName: signer?.nomComplet ?? null,
      template: templateQuery.data?.template, extras: { payments: paymentsQuery.data, kmDepart: rental?.kmDepart, kmRetour: rental?.kmRetour, carburantDepart: rental?.carburantDepart },
      upload: (args) => uploadPdf.mutateAsync(args),
    });
  }

  async function send() {
    if (!contract || !customer) return;
    setSending(true);
    setError(null);
    try {
      await ensurePdf();
      const link = await createContractLink(contract.id);
      await Linking.openURL(whatsappLink(customer.telephone, t('departure.started.whatsapp', { customer: customer.nomComplet, vehicle: vehicleLabel, link: link.url })));
    } catch (cause) {
      setError(t(shareErrorKey(cause)));
    } finally {
      setSending(false);
    }
  }

  if (!rental || !vehicle || !customer) return <SafeAreaView className="flex-1 items-center justify-center bg-background"><ActivityIndicator color={Palette.primary} /></SafeAreaView>;

  return (
    <SafeAreaView className="flex-1 bg-background" edges={['top', 'left', 'right', 'bottom']}>
      <ScrollView contentContainerStyle={{ gap: 16, padding: 24, paddingTop: 48 }}>
        <View className="items-center gap-2">
          <View className="h-20 w-20 items-center justify-center rounded-full" style={{ backgroundColor: Palette.primarySoft }}><ThemedText type="subtitle">✓</ThemedText></View>
          <ThemedText type="small" themeColor="primary">{t('departure.started.status')}</ThemedText>
          <ThemedText type="subtitle">{t('departure.started.goodRoad')}</ThemedText>
          <ThemedText type="small" themeColor="textSecondary" className="text-center">{t('departure.started.keys', { vehicle: vehicleLabel, customer: customer.nomComplet })}</ThemedText>
        </View>

        <View className="gap-3 rounded-3xl border border-border bg-card p-4">
          <ThemedText type="small" themeColor="textSecondary">{t('departure.started.returnPlanned')}</ThemedText>
          <ThemedText type="smallBold">{end ? `${end.toLocaleDateString(locale, { weekday: 'short', day: 'numeric', month: 'short' })} · ${end.toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit' })}` : '—'}</ThemedText>
          <ThemedText type="small" themeColor="textSecondary">{t('departure.started.inDays', { count: days })}</ThemedText>
          <View className="flex-row gap-4 pt-1">
            <View className="flex-1"><ThemedText type="small" themeColor="textSecondary">{t('departure.started.km')}</ThemedText><ThemedText type="smallBold">{(rental.kmDepart ?? inspection?.kilometrage)?.toLocaleString('fr-FR') ?? '—'} km</ThemedText></View>
            <View className="flex-1"><ThemedText type="small" themeColor="textSecondary">{t('departure.started.fuel')}</ThemedText><ThemedText type="smallBold">{fuelEighths !== null ? `${fuelEighths}/8` : rental.carburantDepart != null ? `${rental.carburantDepart} %` : '—'}</ThemedText></View>
            <View className="flex-1"><ThemedText type="small" themeColor="textSecondary">{t('departure.started.state')}</ThemedText><ThemedText type="smallBold" style={{ color: Palette.success }}>{state.kind === 'skipped' ? t('departure.started.skipped') : t('departure.started.signed')}</ThemedText></View>
          </View>
        </View>
        <ThemedText type="small" themeColor="textSecondary" className="text-center">{t('departure.started.sealed')}</ThemedText>
        {error ? <ThemedText type="small" className="text-center" style={{ color: Palette.error }}>{error}</ThemedText> : null}

        <Button icon="logo-whatsapp" label={t('departure.started.send')} loadingLabel={t('departure.started.sending')} loading={sending} disabled={!contract} onPress={send} />
        <Button variant="secondary" label={t('departure.started.viewDossier')} onPress={() => router.dismissTo(`/locations/${id}`)} />
        <Button variant="link" label={t('departure.started.home')} onPress={() => router.dismissTo('/accueil')} />
      </ScrollView>
    </SafeAreaView>
  );
}

/** Écran du parcours : n'est montré que pour une location dans le bon état (sinon retour à la fiche de la location). */
export default function Route() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return (
    <RentalGate id={id} allowed={['en_cours', 'terminee']}>
      <DepartStartedScreen />
    </RentalGate>
  );
}
