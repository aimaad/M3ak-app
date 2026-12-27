import { useUndo } from '@/components/undo-toast';
import { router, useLocalSearchParams } from 'expo-router';
import { ActivityIndicator, Alert, Pressable, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import { Brand, Palette } from '@/constants/theme';
import { HText } from '@/features/dashboard/home-ui';
import { DetailHeader, HeroCard, IconBadge, InfoList, SectionTitle, WhiteCard } from '@/features/customers/detail/detail-ui';
import { formatPhoneGroups } from '@/features/customers/list-alerts';
import { HistorySheet } from '@/features/rentals/late/history-sheet';
import { useMyAgency } from '@/features/agency/hooks';
import { CustomerDocumentsSection } from '@/features/customers/customer-documents-section';
import { CustomerNotesSection } from '@/features/customers/customer-notes-section';
import { DriverList } from '@/features/customers/driver-list';
import {
  useArchiveCustomer,
  useCustomer,
  useReactivateCustomer,
  useSetCustomerConsent,
} from '@/features/customers/hooks';
import { useSession } from '@/features/auth/session-context';
import { deriveRentalIncidents } from '@/features/rentals/incidents';
import { useCustomerRentals } from '@/features/rentals/hooks';
import { useAllPayments } from '@/features/payments/hooks';
import { useLanguage } from '@/i18n/use-language';
import { useRefreshOnFocus } from '@/hooks/use-refresh-on-focus';
import { safeBack } from '@/lib/navigation';

function formatShortDate(iso: string): string {
  return new Date(iso).toLocaleDateString('fr-FR', { day: '2-digit', month: 'short', year: 'numeric' });
}

export default function ClientDetailScreen() {
  // Les onglets restent montés : on recharge ces données quand l'écran redevient visible (voir use-refresh-on-focus.ts).
  useRefreshOnFocus([['customers'], ['rentals']]);
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t } = useLanguage();
  const agencyQuery = useMyAgency();
  const { session } = useSession();
  const { data: customer, isLoading, isError } = useCustomer(id);
  const archiveCustomer = useArchiveCustomer();
  const reactivateCustomer = useReactivateCustomer();
  const { showUndo } = useUndo();
  const setConsent = useSetCustomerConsent();
  const { data: rentals = [] } = useCustomerRentals(customer?.id);
  const { data: allPayments = [] } = useAllPayments();
  const [historyOpen, setHistoryOpen] = useState(false);

  const isManager = agencyQuery.data?.role === 'owner' || agencyQuery.data?.role === 'manager';

  const rentalIds = new Set(rentals.map((rental) => rental.id));
  const customerPayments = allPayments.filter((payment) => rentalIds.has(payment.rentalId));
  const incidents = deriveRentalIncidents(rentals);

  function handleToggleConsent() {
    if (!customer) return;
    setConsent.mutate({ id: customer.id, consent: !customer.consentementDonnees });
  }

  /** Archive tout de suite (réversible) puis laisse quelques secondes pour annuler. */
  function handleArchive() {
    if (!customer) return;
    const id = customer.id;
    archiveCustomer.mutate(id, {
      onSuccess: () =>
        showUndo({
          message: t('undoToast.customerArchived'),
          actionLabel: t('undoToast.undo'),
          onUndo: () => reactivateCustomer.mutateAsync(id),
          onUndoError: () => Alert.alert(t('common.appName'), t('undoToast.failed')),
        }),
      onError: () => Alert.alert(t('common.appName'), t('customer.archiveError')),
    });
  }

  const goEdit = () => customer && router.push(`/clients/${customer.id}/modifier`);

  function handleReactivate() {
    if (!customer) return;
    reactivateCustomer.mutate(customer.id, {
      onError: () => Alert.alert(t('common.appName'), t('customer.archiveError')),
    });
  }

  return (
    <ThemedView className="flex-1" style={{ backgroundColor: '#F2F2F0' }}>
      <SafeAreaView className="w-full flex-1" edges={['top', 'left', 'right']}>
        <DetailHeader onBack={() => safeBack('/clients')} onHistory={customer ? () => setHistoryOpen(true) : undefined} onEdit={customer ? () => router.push(`/clients/${customer.id}/modifier`) : undefined} />

        {isLoading ? (
          <View className="flex-1 items-center justify-center">
            <ActivityIndicator color={Palette.primary} />
          </View>
        ) : isError ? (
          <View className="flex-1 items-center justify-center px-8">
            <ThemedText type="default" themeColor="textSecondary" className="text-center">
              {t('customer.loadError')}
            </ThemedText>
          </View>
        ) : !customer ? (
          <View className="flex-1 items-center justify-center px-8">
            <ThemedText type="default" themeColor="textSecondary">
              {t('customer.notFound')}
            </ThemedText>
          </View>
        ) : (
          <ScrollView contentContainerStyle={{ gap: 22, paddingBottom: 48 }}>
            <HeroCard
              name={customer.nomComplet} typeLabel={`${t(`customer.type.${customer.typeClient}`)}${customer.archivedAt ? ` · ${t('customer.archivedBadge')}` : ''}`}
              phone={customer.telephone} email={customer.email} onAddEmail={goEdit}
            />

            <View style={{ gap: 10, paddingHorizontal: 16 }}>
              <SectionTitle>{t('customer.sections.coordonnees')}</SectionTitle>
              <InfoList rows={[
                { label: t('customer.fields.telephone'), value: customer.telephone ? formatPhoneGroups(customer.telephone) : null, mono: true, onAdd: goEdit },
                { label: t('customer.fields.telephoneSecondaire'), value: customer.telephoneSecondaire ? formatPhoneGroups(customer.telephoneSecondaire) : null, mono: true, onAdd: goEdit },
                { label: t('customer.fields.email'), value: customer.email, onAdd: goEdit },
                { label: t('customer.fields.adresse'), value: customer.adresse, onAdd: goEdit },
                { label: t('customer.fields.ville'), value: customer.ville, onAdd: goEdit },
                { label: t('customer.fields.cin'), value: customer.cinOuPasseport, mono: true, onAdd: goEdit },
                { label: t('customer.fields.permis'), value: customer.numeroPermis, mono: true, onAdd: goEdit },
                ...(customer.typeClient === 'entreprise' ? [
                  { label: t('customer.fields.raisonSociale'), value: customer.raisonSociale, onAdd: goEdit },
                  { label: t('customer.fields.ice'), value: customer.ice, mono: true, onAdd: goEdit },
                ] : []),
              ]} />
            </View>

            <View style={{ paddingHorizontal: 16 }}>
            <CustomerDocumentsSection
              agencyId={customer.agencyId}
              owner={{ kind: 'customer', id: customer.id }}
              canDelete={isManager}
            />
            </View>

            <View style={{ paddingHorizontal: 16 }}>
            <CustomerNotesSection
              agencyId={customer.agencyId}
              customerId={customer.id}
              role={agencyQuery.data?.role ?? null}
              userId={session?.user.id ?? null}
            />
            </View>

            <View style={{ gap: 10, paddingHorizontal: 16 }}>
              <SectionTitle>{t('customer.sections.conducteurs')}</SectionTitle>
              <DriverList agencyId={customer.agencyId} customerId={customer.id} canRemove={isManager} />
            </View>

            <View style={{ gap: 10, paddingHorizontal: 16 }}>
              <SectionTitle>{t('customer.paymentsSection')}</SectionTitle>
              {customerPayments.length === 0 ? (
                <WhiteCard><HText size={13} color={Palette.textSecondary}>{t('customer.noPayments')}</HText></WhiteCard>
              ) : (
                customerPayments.map((payment) => (
                  <View key={payment.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, borderRadius: 24, backgroundColor: Brand.white, borderWidth: 1, borderColor: Palette.border, padding: 14 }}>
                    <IconBadge icon="cash-outline" />
                    <HText size={14} color={Palette.textSecondary} style={{ flex: 1 }}>{t(`locations.paymentMethods.${payment.methode}`)}</HText>
                    <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 5 }}>
                      <HText font="display" weight="bold" size={20} color={Brand.graphite}>{payment.montant.toLocaleString('fr-FR')}</HText>
                      <HText size={11} color={Palette.textSecondary}>MAD</HText>
                    </View>
                  </View>
                ))
              )}
            </View>

            <View style={{ gap: 10, paddingHorizontal: 16 }}>
              <SectionTitle>{t('customer.detail.consentTitle')}</SectionTitle>
              <View style={{ gap: 12, borderRadius: 24, backgroundColor: Brand.white, borderWidth: 1, borderColor: Palette.border, padding: 14 }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
                  <IconBadge icon="shield-checkmark-outline" tone={customer.consentementDonnees ? 'ink' : 'orange'} />
                  <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                    <HText weight="bold" size={14} color={Brand.graphite}>{customer.consentementDonnees ? t('customer.consentGiven') : t('customer.consentMissing')}</HText>
                    {customer.consentementDonnees && customer.consentementDate ? <HText size={12} color={Palette.textSecondary}>{t('customer.consentDate', { date: formatShortDate(customer.consentementDate) })}</HText> : null}
                  </View>
                </View>
                <Pressable onPress={handleToggleConsent} disabled={setConsent.isPending} accessibilityRole="button" style={{ minHeight: 46, borderRadius: 23, paddingHorizontal: 14, alignItems: 'center', backgroundColor: '#F0F0EE', justifyContent: 'center', opacity: setConsent.isPending ? 0.5 : 1 }}>
                  <HText weight="bold" size={12} color={Brand.graphite}>{customer.consentementDonnees ? t('customer.consentRevoke') : t('customer.consentGive')}</HText>
                </Pressable>
              </View>
            </View>

            {isManager ? (
              <Pressable onPress={customer.archivedAt ? handleReactivate : handleArchive} accessibilityRole="button" style={{ alignSelf: 'center', minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 16 }}>
                <Ionicons name="archive-outline" size={17} color={Palette.textSecondary} />
                <HText weight="bold" size={14} color={Palette.textSecondary}>{customer.archivedAt ? t('customer.reactivate') : t('customer.detail.archiveCta')}</HText>
              </Pressable>
            ) : null}
          </ScrollView>
        )}
      </SafeAreaView>
      <HistorySheet
        visible={historyOpen} onClose={() => setHistoryOpen(false)}
        rows={rentals.map((rental) => {
          const flags = incidents.filter((incident) => incident.rentalId === rental.id).map((incident) => t(`customer.incidents.${incident.type}`));
          return {
            id: rental.id,
            title: `${rental.numero} · ${t(`locations.status.${rental.statut}`)}`,
            detail: [`${formatShortDate(rental.dateDebutPrevue)} → ${formatShortDate(rental.dateFinPrevue)}`, rental.prixTotal != null ? `${rental.prixTotal.toLocaleString('fr-FR')} MAD` : null, ...flags].filter(Boolean).join(' · '),
            onPress: () => router.push(`/locations/${rental.id}`),
          };
        })}
      />
    </ThemedView>
  );
}
