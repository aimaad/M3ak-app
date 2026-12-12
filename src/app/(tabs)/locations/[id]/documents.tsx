import * as Clipboard from 'expo-clipboard';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, Alert, Linking, Pressable, ScrollView, Share, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ThemedView } from '@/components/themed-view';
import { Palette } from '@/constants/theme';
import { useAgencyDetails, useMyAgency } from '@/features/agency/hooks';
import { useContractSharing } from '@/features/contracts/use-contract-sharing';
import { useCustomer } from '@/features/customers/hooks';
import { HText, MicroLabel } from '@/features/dashboard/home-ui';
import { useDeposit } from '@/features/deposits/hooks';
import { useDepartInspection, useRetourInspection } from '@/features/departure/hooks';
import { shareRemoteFile } from '@/features/rentals/late/share-file';
import { shareErrorKey, type ContractLink } from '@/features/departure/share';
import { issueDepositReceipt, issuePaymentReceipt, type ReceiptContext } from '@/features/documents/receipts';
import { usePaymentsForRental } from '@/features/payments/hooks';
import { whatsappLink } from '@/features/rentals/booking/confirmation-message';
import { buildAndUploadAvenantPdf } from '@/features/rentals/extension/avenant-document';
import { clearFailure, listDocumentFailures } from '@/features/documents/retry';
import { createDocumentLink } from '@/features/rentals/extension/api';
import { useAvenants, useRentalDocuments } from '@/features/rentals/extension/hooks';
import { avenantStateKey } from '@/features/rentals/extension/model';
import { useHistoryAuthors } from '@/features/rentals/fiche/authors';
import { authorNear } from '@/features/rentals/fiche/model';
import { useRental } from '@/features/rentals/hooks';
import { displayName } from '@/features/vehicles/detail/names';
import { useVehicle } from '@/features/vehicles/hooks';
import { useLanguage } from '@/i18n/use-language';
import { useQuery, useQueryClient } from '@tanstack/react-query';

function Row({ title, sub, icon, bg, fg, onPress, disabled, last, trailing }: { title: string; sub: string; icon: string; bg: string; fg: string; onPress?: () => void; disabled?: boolean; last?: boolean; trailing?: React.ReactNode }) {
  return (
    <Pressable onPress={onPress} disabled={disabled || !onPress} accessibilityRole="button" style={{ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, minHeight: 64, opacity: disabled ? 0.6 : 1, borderBottomWidth: last ? 0 : 1, borderBottomColor: '#EEF0F0' }}>
      <View style={{ width: 42, height: 42, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: bg }}><HText weight="bold" size={9} color={fg}>{icon}</HText></View>
      <View style={{ flex: 1, gap: 2 }}><HText weight="semibold" size={14}>{title}</HText><HText size={12} color={Palette.textSecondary}>{sub}</HText></View>
      {trailing ?? <HText weight="bold" size={14} color={Palette.textSecondary}>›</HText>}
    </Pressable>
  );
}

function Pill({ text, bg, fg }: { text: string; bg: string; fg: string }) {
  return (
    <View style={{ alignSelf: 'flex-start', height: 22, borderRadius: 11, backgroundColor: bg, paddingHorizontal: 8, justifyContent: 'center' }}><HText weight="bold" size={11} color={fg}>{text}</HText></View>
  );
}


/**
 * Documents de la location : contrat et avenants, état des lieux, reçus de paiement et de caution, pièces du client.
 * Les reçus sont créés à l'enregistrement du paiement ; pour les anciens paiements, au premier appui (un seul PDF à la fois).
 * Chaque envoi crée un lien sécurisé valable 48 heures.
 */
export default function DocumentsScreen() {
  const { id, avenant, encaisser } = useLocalSearchParams<{ id: string; avenant?: string; encaisser?: string }>();
  const { t, language } = useLanguage();
  const locale = language === 'ar' ? 'ar-MA' : 'fr-FR';
  const qc = useQueryClient();
  const { data: rental } = useRental(id);
  const { data: customer } = useCustomer(rental?.customerId);
  const { data: vehicle } = useVehicle(rental?.vehicleId);
  const agencyQuery = useMyAgency();
  const details = useAgencyDetails(agencyQuery.data?.agencyId);
  const { contract, createLink, ready } = useContractSharing(id);
  const avenants = useAvenants(id).data ?? [];
  const documents = useRentalDocuments(id).data ?? [];
  const payments = (usePaymentsForRental(id).data ?? []).filter((p) => p.statut === 'paye');
  const deposit = useDeposit(id).data ?? null;
  const authors = useHistoryAuthors(id).data ?? [];
  const departInspection = useDepartInspection(id).data ?? null;
  const retourInspection = useRetourInspection(id).data ?? null;
  const [busy, setBusy] = useState<string | null>(null);
  const failuresQuery = useQuery({ queryKey: ['document-failures'], queryFn: listDocumentFailures });
  const failures = (failuresQuery.data ?? []).filter((f) => f.rentalId === id);

  if (!rental || !customer || !vehicle) {
    return <ThemedView className="flex-1"><View className="flex-1 items-center justify-center"><ActivityIndicator color={Palette.primary} /></View></ThemedView>;
  }

  const customerName = customer.nomComplet;
  const vehicleLabel = displayName(vehicle);
  const fmt = (iso: string) => `${new Date(iso).toLocaleDateString(locale, { day: 'numeric', month: 'short' })} ${new Date(iso).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}`;
  const mad = (n: number) => `${Math.round(n).toLocaleString('fr-FR')} MAD`;
  const ctx: ReceiptContext = {
    agencyId: rental.agencyId, rentalId: rental.id, rentalNumero: rental.numero, customerName, vehicleLabel, plate: vehicle.immatriculation,
    agencyName: agencyQuery.data?.agencyName ?? '', details: details.data,
  };
  const docOf = (kind: string, refId: string) => documents.filter((d) => d.kind === kind && d.refId === refId).sort((a, b) => b.version - a.version)[0] ?? null;

  async function guarded(key: string, action: () => Promise<void>) {
    if (busy) return;
    setBusy(key);
    try { await action(); } catch (cause) { Alert.alert(t('common.appName'), t(shareErrorKey(cause))); } finally { setBusy(null); }
  }

  /** « Refaire maintenant » : refabrique les PDF qui ont échoué (le serveur efface l'échec dès que le document existe). */
  const redoFailures = () => guarded('redo', async () => {
    for (const f of failures) {
      if (f.kind === 'avenant') {
        await buildAndUploadAvenantPdf({ avenantId: f.refId, agencyId: rental.agencyId, rentalId: rental.id, rentalNumero: rental.numero, customerName, vehicleLabel, plate: vehicle.immatriculation, agencyName: agencyQuery.data?.agencyName ?? '', details: details.data, supersede: avenants.find((a) => a.id === f.refId)?.status === 'signe_au_retour' && !!docOf('avenant', f.refId) });
      } else if (f.kind === 'contract') {
        await createLink();
        await clearFailure('contract', f.refId);
      } else if (f.kind === 'receipt_payment') {
        const p = payments.find((x) => x.id === f.refId);
        if (p) await issuePaymentReceipt(ctx, { id: p.id, montant: p.montant, methode: p.methode, datePaiement: p.datePaiement }, authorNear(authors, 'payment_recorded', p.datePaiement));
      } else if (deposit && deposit.id === f.refId) {
        await issueDepositReceipt(ctx, { id: deposit.id, montantBloque: deposit.montantBloque, at: rental.dateDepartReel ?? rental.createdAt, mode: rental.cautionMode ?? null });
      }
    }
    await refreshDocs();
    await failuresQuery.refetch();
  });

  const refreshDocs = () => qc.invalidateQueries({ queryKey: ['rentals', id, 'documents'] });
  const sendWhatsapp = (message: string) => void Linking.openURL(whatsappLink(customer.telephone, message));
  const offer = (title: string, link: ContractLink) => {
    const message = t('locations.documents.whatsapp', { customer: customerName, title, link: link.url });
    const buttons = [
      ...(link.canOpen ? [{ text: t('locations.documents.open'), onPress: () => void shareRemoteFile(link.url, `${title.replace(/[^\w.-]+/g, '-')}.pdf`, 'application/pdf', 'com.adobe.pdf').catch((cause) => Alert.alert(t('common.appName'), t(shareErrorKey(cause)))) }] : []),
      { text: t('locations.documents.send'), onPress: () => sendWhatsapp(message) },
      { text: t('common.cancel'), style: 'cancel' as const },
    ];
    Alert.alert(title, t('locations.documents.linkNote'), buttons);
  };

  const openAvenant = (aId: string, title: string, copy = false) => guarded(`av-${aId}`, async () => {
    const doc = docOf('avenant', aId);
    if (!doc) { Alert.alert(t('common.appName'), t('locations.documents.noPdf')); return; }
    const link = await createDocumentLink(doc.id);
    if (copy) { await Clipboard.setStringAsync(link.url); Alert.alert(t('common.appName'), t('locations.documents.copied')); return; }
    offer(title, link);
  });

  const openPaymentReceipt = (p: (typeof payments)[number]) => guarded(`pay-${p.id}`, async () => {
    let doc = docOf('receipt_payment', p.id);
    if (!doc) {
      if (!(p.montant > 0)) { Alert.alert(t('common.appName'), t('locations.documents.receiptNeedsAmount')); return; }
      const docId = await issuePaymentReceipt(ctx, { id: p.id, montant: p.montant, methode: p.methode, datePaiement: p.datePaiement }, authorNear(authors, 'payment_recorded', p.datePaiement));
      await refreshDocs();
      doc = { id: docId, rentalId: rental.id, kind: 'receipt_payment', refId: p.id, version: 1, createdAt: '' };
    }
    offer(t('locations.documents.paymentReceipt'), await createDocumentLink(doc.id));
  });

  const openDepositReceipt = () => guarded('deposit', async () => {
    if (!deposit) return;
    let doc = docOf('receipt_deposit', deposit.id);
    if (!doc) {
      if (!(deposit.montantBloque > 0)) { Alert.alert(t('common.appName'), t('locations.documents.receiptNeedsAmount')); return; }
      const docId = await issueDepositReceipt(ctx, { id: deposit.id, montantBloque: deposit.montantBloque, at: rental.dateDepartReel ?? rental.createdAt, mode: rental.cautionMode ?? null });
      await refreshDocs();
      doc = { id: docId, rentalId: rental.id, kind: 'receipt_deposit', refId: deposit.id, version: 1, createdAt: '' };
    }
    offer(t('locations.documents.depositReceipt'), await createDocumentLink(doc.id));
  });

  const newContractLink = () => guarded('contract', async () => {
    if (!ready) return;
    offer(t('locations.documents.contract'), await createLink());
  });

  /** Tous les liens (contrat + PDF enregistrés) dans un seul message : envoi WhatsApp ou partage. */
  const allLinks = async (mode: 'whatsapp' | 'share') => guarded('all', async () => {
    const lines: string[] = [];
    if (contract && ['signe', 'en_cours', 'cloture'].includes(contract.statut) && ready) lines.push(`${t('locations.documents.contract')} : ${(await createLink()).url}`);
    for (const d of documents) {
      const label = d.kind === 'avenant' ? t('locations.documents.avenant') : d.kind === 'receipt_payment' ? t('locations.documents.paymentReceipt') : t('locations.documents.depositReceipt');
      lines.push(`${label} : ${(await createDocumentLink(d.id)).url}`);
    }
    if (lines.length === 0) { Alert.alert(t('common.appName'), t('locations.documents.nothingToSend')); return; }
    const message = t('locations.documents.whatsappAll', { customer: customerName, numero: rental.numero, list: lines.join('\n') });
    if (mode === 'whatsapp') sendWhatsapp(message); else await Share.share({ message });
  });

  const card = { backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#E2E4E5', borderRadius: 22, overflow: 'hidden' as const };
  const contractSigned = !!contract && ['signe', 'en_cours', 'cloture'].includes(contract.statut);

  return (
    <ThemedView className="flex-1">
      <SafeAreaView className="w-full flex-1" edges={['top', 'left', 'right']}>
        <View style={{ paddingHorizontal: 20, paddingTop: 10, flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          <Pressable onPress={() => (router.canGoBack() ? router.back() : router.replace({ pathname: '/locations/[id]', params: { id: rental.id } }))} accessibilityRole="button" accessibilityLabel={t('common.back')} style={{ width: 44, height: 44, borderRadius: 22, borderWidth: 1, borderColor: '#E2E4E5', backgroundColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center' }}>
            <HText weight="bold" size={18}>{language === 'ar' ? '›' : '‹'}</HText>
          </Pressable>
          <View style={{ flex: 1 }}><HText weight="bold" size={20} font="display">{t('locations.documents.title')}</HText><HText size={12} color={Palette.textSecondary}>{`${rental.numero} · ${customerName}`}</HText></View>
        </View>

        <ScrollView contentContainerStyle={{ padding: 20, gap: 14, paddingBottom: 40 }}>
          {failures.length > 0 ? (
            <View style={{ backgroundColor: '#FFF6DB', borderRadius: 18, borderWidth: 1, borderColor: '#F0DFA0', padding: 14, gap: 8 }}>
              <HText weight="bold" size={14} color="#7A5A00">{t('locations.documents.failedTitle', { count: failures.length })}</HText>
              <HText size={12} color="#7A5A00">{t('locations.documents.failedBody')}</HText>
              <Pressable onPress={() => void redoFailures()} disabled={busy !== null} accessibilityRole="button" style={{ height: 42, borderRadius: 13, backgroundColor: '#202527', alignItems: 'center', justifyContent: 'center', opacity: busy ? 0.6 : 1 }}>
                {busy === 'redo' ? <ActivityIndicator color="#FFFFFF" /> : <HText weight="bold" size={13} color="#FFFFFF">{t('locations.documents.redoNow')}</HText>}
              </Pressable>
            </View>
          ) : null}
          {avenant ? (
            <View style={{ backgroundColor: '#E5F5EC', borderColor: '#A8DCC0', borderWidth: 1, borderRadius: 18, padding: 14, gap: 8 }}>
              <HText weight="bold" size={14}>{t('locations.documents.extended')}</HText>
              {encaisser === '1' ? (
                <Pressable onPress={() => router.replace({ pathname: '/locations/[id]', params: { id: rental.id } })} accessibilityRole="button" style={{ height: 42, borderRadius: 13, backgroundColor: '#202527', alignItems: 'center', justifyContent: 'center' }}>
                  <HText weight="bold" size={13} color="#FFFFFF">{t('locations.documents.collectNow')}</HText>
                </Pressable>
              ) : null}
            </View>
          ) : null}

          <View style={{ borderRadius: 22, backgroundColor: '#202527', padding: 16, gap: 12 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
              <View style={{ width: 44, height: 44, borderRadius: 14, backgroundColor: 'rgba(76,195,138,0.18)', alignItems: 'center', justifyContent: 'center' }}><HText weight="bold" size={18} color="#4CC38A">✓</HText></View>
              <View style={{ flex: 1, gap: 2 }}><HText weight="bold" size={15} color="#FFFFFF">{t('locations.documents.sealedTitle')}</HText><HText size={12} color="#B4BABC">{t('locations.documents.sealedText')}</HText></View>
            </View>
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <Pressable onPress={() => void allLinks('whatsapp')} disabled={busy !== null} accessibilityRole="button" style={{ flex: 1, height: 44, borderRadius: 14, backgroundColor: '#1A7F53', alignItems: 'center', justifyContent: 'center', opacity: busy ? 0.6 : 1 }}>
                {busy === 'all' ? <ActivityIndicator color="#FFFFFF" /> : <HText weight="bold" size={13} color="#FFFFFF">{t('locations.documents.sendClient')}</HText>}
              </Pressable>
              <Pressable onPress={() => void allLinks('share')} disabled={busy !== null} accessibilityRole="button" style={{ flex: 1, height: 44, borderRadius: 14, borderWidth: 1, borderColor: 'rgba(255,255,255,0.18)', alignItems: 'center', justifyContent: 'center', opacity: busy ? 0.6 : 1 }}>
                <HText weight="bold" size={13} color="#FFFFFF">{t('locations.documents.shareLinks')}</HText>
              </Pressable>
            </View>
          </View>

          <MicroLabel>{t('locations.documents.sectionContract')}</MicroLabel>
          <View style={card}>
            {contract ? (
              <Row title={t('locations.documents.contract')} icon="PDF" bg="#F6F6F5" fg="#CA531D" last={avenants.length === 0 && !contractSigned}
                sub={contract.numero} onPress={() => router.push(`/contrats/${contract.id}`)}
                trailing={<Pill text={t(contractSigned ? 'locations.documents.contractSigned' : 'locations.documents.contractToSign')} bg={contractSigned ? '#E5F5EC' : '#FFF6DB'} fg={contractSigned ? '#1A7F53' : '#7A5A00'} />} />
            ) : (
              <Row title={t('locations.documents.contract')} icon="PDF" bg="#F1F2F2" fg="#7C8487" sub={t('locations.fiche.contract.toSignHint')} disabled last={avenants.length === 0} />
            )}
            {contractSigned ? (
              <Pressable onPress={() => void newContractLink()} disabled={busy !== null || !ready} accessibilityRole="button" style={{ margin: 14, marginTop: 0, height: 42, borderRadius: 13, backgroundColor: '#202527', alignItems: 'center', justifyContent: 'center', opacity: busy ? 0.6 : 1 }}>
                {busy === 'contract' ? <ActivityIndicator color="#FFFFFF" /> : <HText weight="bold" size={13} color="#FFFFFF">{t('departure.dossier.newLink')}</HText>}
              </Pressable>
            ) : null}
            {avenants.map((a, i) => {
              const pending = avenantStateKey(a) === 'remotePending';
              const title = t('locations.documents.avenantLine', { numero: a.numero, days: a.extraDays });
              return (
                <View key={a.id} style={{ borderTopWidth: 1, borderTopColor: '#EEF0F0' }}>
                  <Row title={title} icon="AVE" bg={pending ? '#FFF6DB' : '#E5F5EC'} fg={pending ? '#7A5A00' : '#1A7F53'} last
                    sub={`${t('locations.documents.agreedOn', { date: fmt(a.agreedAt) })}${a.createdByFirstName ? ` · ${t('locations.fiche.history.by', { name: a.createdByFirstName })}` : ''}`}
                    onPress={() => void openAvenant(a.id, title)}
                    trailing={busy === `av-${a.id}` ? <ActivityIndicator color={Palette.primary} /> : <Pill text={t(`locations.fiche.avenants.${avenantStateKey(a)}`)} bg={pending ? '#FFF6DB' : '#E5F5EC'} fg={pending ? '#7A5A00' : '#1A7F53'} />} />
                  {documents.filter((d) => d.kind === 'avenant' && d.refId === a.id).sort((x, y) => y.version - x.version).slice(1).map((old) => (
                    <Pressable key={old.id} accessibilityRole="button" onPress={() => void guarded(`old-${old.id}`, async () => { offer(`${title} (v${old.version})`, await createDocumentLink(old.id)); })} style={{ paddingHorizontal: 14, paddingBottom: 8 }}>
                      <HText size={12} color={Palette.textSecondary}>{t('locations.documents.olderVersion', { version: old.version, date: old.createdAt ? fmt(old.createdAt) : '' })}</HText>
                    </Pressable>
                  ))}
                  <View style={{ paddingHorizontal: 14, paddingBottom: i === avenants.length - 1 ? 14 : 10, flexDirection: 'row', gap: 8 }}>
                    <Pressable onPress={() => void openAvenant(a.id, title)} accessibilityRole="button" style={{ flex: 1, height: 42, borderRadius: 13, backgroundColor: '#202527', alignItems: 'center', justifyContent: 'center' }}><HText weight="bold" size={13} color="#FFFFFF">{t('locations.documents.resend')}</HText></Pressable>
                    <Pressable onPress={() => void openAvenant(a.id, title, true)} accessibilityRole="button" style={{ flex: 1, height: 42, borderRadius: 13, borderWidth: 1, borderColor: '#E2E4E5', backgroundColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center' }}><HText weight="bold" size={13}>{t('locations.documents.copyLink')}</HText></Pressable>
                  </View>
                </View>
              );
            })}
          </View>

          {documents.some((d) => d.kind === 'notice') ? (
            <>
              <MicroLabel>{t('locations.documents.sectionNotices')}</MicroLabel>
              <View style={card}>
                {documents.filter((d) => d.kind === 'notice').map((d, i, all) => {
                  const title = t('locations.documents.noticeLine', { n: i + 1 });
                  return (
                    <Row key={d.id} title={title} icon="MED" bg="#FFF1EA" fg="#B5481A" last={i === all.length - 1} sub={d.createdAt ? fmt(d.createdAt) : ''}
                      onPress={() => void guarded(`not-${d.id}`, async () => { offer(title, await createDocumentLink(d.id)); })}
                      trailing={busy === `not-${d.id}` ? <ActivityIndicator color={Palette.primary} /> : undefined} />
                  );
                })}
              </View>
            </>
          ) : null}

          <MicroLabel>{t('locations.documents.sectionState')}</MicroLabel>
          <View style={card}>
            <Row title={t('locations.documents.departState')} icon="PDF" bg="#FFF1EA" fg="#B5481A" disabled={!departInspection || departInspection.skipped}
              sub={departInspection && !departInspection.skipped ? (rental.dateDepartReel ? fmt(rental.dateDepartReel) : t('locations.documents.signed')) : t('locations.documents.notDone')}
              onPress={() => router.push({ pathname: '/locations/[id]/inspection-analyse', params: { id: rental.id, type: 'depart' } })} />
            {payments.map((p) => {
              const doc = docOf('receipt_payment', p.id);
              const known = p.montant > 0;
              return (
                <Row key={p.id} title={known ? `${t('locations.documents.paymentReceipt')} · ${mad(p.montant)}` : t('locations.documents.paymentReceipt')} icon="REÇU" bg="#E5F5EC" fg="#1A7F53"
                  sub={`${t(`locations.paymentMethods.${p.methode}`)} · ${fmt(p.datePaiement)}${doc ? '' : ` · ${t('locations.documents.createdOnOpen')}`}`}
                  onPress={() => void openPaymentReceipt(p)} disabled={!doc && !known}
                  trailing={busy === `pay-${p.id}` ? <ActivityIndicator color={Palette.primary} /> : undefined} />
              );
            })}
            {deposit && deposit.montantBloque > 0 ? (
              <Row title={`${t('locations.documents.depositReceipt')} · ${mad(deposit.montantBloque)}`} icon="CAU" bg="#F1F2F2" fg="#4A5153"
                sub={`${t(`departure.signature.depositMode.${rental.cautionMode ?? 'carte'}`)}${docOf('receipt_deposit', deposit.id) ? '' : ` · ${t('locations.documents.createdOnOpen')}`}`}
                onPress={() => void openDepositReceipt()} trailing={busy === 'deposit' ? <ActivityIndicator color={Palette.primary} /> : undefined} />
            ) : null}
            <Row title={t('locations.documents.returnState')} icon="RET" bg="#F1F2F2" fg="#7C8487" last disabled={!retourInspection}
              sub={retourInspection ? t('locations.documents.signed') : t('locations.documents.returnLater')}
              onPress={() => router.push({ pathname: '/locations/[id]/inspection-retour', params: { id: rental.id } })} />
          </View>

          <MicroLabel>{t('locations.documents.sectionClient')}</MicroLabel>
          <Pressable onPress={() => router.push({ pathname: '/clients/[id]', params: { id: customer.id } })} accessibilityRole="button" style={{ ...card, padding: 14, flexDirection: 'row', alignItems: 'center', gap: 12 }}>
            <View style={{ flex: 1, gap: 2 }}><HText weight="bold" size={14}>{customerName}</HText><HText size={12} color={Palette.textSecondary}>{t('locations.documents.clientDocs')}</HText></View>
            <HText weight="bold" size={14} color={Palette.textSecondary}>›</HText>
          </Pressable>
        </ScrollView>
      </SafeAreaView>
    </ThemedView>
  );
}
