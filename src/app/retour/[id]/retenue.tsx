import * as Print from 'expo-print';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useSigningLock } from '@/features/signatures/use-signing-lock';
import { ActivityIndicator, Alert, Linking, Modal, Pressable, ScrollView, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Button } from '@/components/form';
import { ThemedText } from '@/components/themed-text';
import { Brand, Palette } from '@/constants/theme';
import { useMyAgency } from '@/features/agency/hooks';
import { toInspectionState } from '@/features/departure/api';
import { etatDone } from '@/features/departure/flow';
import { useDepartInspection, useRetourInspection } from '@/features/departure/hooks';
import { whatsappLink } from '@/features/rentals/booking/confirmation-message';
import { createReportLink, loadBeforeAfter, setSettlementReport } from '@/features/return/api';
import { errorDetail } from '@/features/return/error-detail';
import { ProofSheet } from '@/features/return/proof-sheet';
import { buildReportHtml } from '@/features/return/report';
import { uploadFile } from '@/features/storage/api';
import { listFindings } from '@/features/inspections/v2-api';
import { useCustomer } from '@/features/customers/hooks';
import { useDeposit } from '@/features/deposits/hooks';
import { lateCoverage } from '@/features/return/late-coverage';
import { ADJUST_REASONS, DEFAULT_EQUIPMENT_KEYS, canValidateRetenue, describeBasis, equipmentName, parseDamageLabel, reasonIsComplete, type AdjustReason } from '@/features/return/flow';
import { useSettlement, useSettlementActions } from '@/features/return/hooks';
import { ReturnHeader } from '@/features/return/return-header';
import type { SettlementLine } from '@/features/return/api';
import { useDeparturePolicy, useRental } from '@/features/rentals/hooks';
import { saveSettlementSignature } from '@/features/signatures/api';
import { buildSignature, isSignatureDrawn } from '@/features/signatures/signature';
import { SignaturePad } from '@/features/signatures/signature-pad';
import { useVehicle } from '@/features/vehicles/hooks';
import { displayName } from '@/features/vehicles/detail/names';
import { useLanguage } from '@/i18n/use-language';
import { RentalGate } from '@/features/rentals/rental-gate';

const money = (n: number) => `${n.toLocaleString('fr-FR', { maximumFractionDigits: 2 })} MAD`;

/**
 * Retour 2/3 : retenue sur la caution, calculée par le serveur. Propriétaire, responsable et — par défaut — l'employé : une ligne par élément avec sa base de calcul et sa preuve ;
 * pour chaque ligne : Accepter (par défaut), Modifier (jamais au-dessus du calculé) ou Retirer, avec une raison obligatoire ; puis signature du client et validation DÉFINITIVE.
 */
function ReturnSettlementScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t } = useLanguage();
  const role = useMyAgency().data?.role ?? null;
  const { data: rental } = useRental(id);
  const policy = useDeparturePolicy(rental?.agencyId).data;
  const manager = canValidateRetenue(role, policy?.employeesCanValidateRetenue ?? true);
  const { data: vehicle } = useVehicle(rental?.vehicleId);
  const { data: customer } = useCustomer(rental?.customerId);
  const deposit = useDeposit(id).data;
  const retour = useRetourInspection(id).data ?? null;
  const done = etatDone(toInspectionState(retour));
  const settlementQuery = useSettlement(id, manager);
  const settlement = settlementQuery.data ?? null;
  const actions = useSettlementActions(id);
  const [editing, setEditing] = useState<{ line: SettlementLine; mode: 'adjust' | 'remove' | 'restore' } | null>(null);
  const [amount, setAmount] = useState('');
  const [reasonCode, setReasonCode] = useState<AdjustReason | null>(null);
  const [reasonText, setReasonText] = useState('');
  const [proof, setProof] = useState<{ title: string; findingId: string } | null>(null);
  const [busyLine, setBusyLine] = useState<string | null>(null);
  const [paths, setPaths] = useState<string[]>([]);
  const [size, setSize] = useState({ width: 0, height: 0 });
  const [drawing, setDrawing] = useState(false);
  const asked = useRef(false);
  const departInspection = useDepartInspection(id).data ?? null;
  const agencyQuery = useMyAgency();
  const [sending, setSending] = useState(false);

  // Le calcul est fait par le serveur dès que l'état au retour est validé (une seule fois).
  useEffect(() => {
    if (manager && done && settlementQuery.isFetched && settlement === null && !asked.current) {
      asked.current = true;
      actions.compute.mutate(false);
    }
  }, [manager, done, settlementQuery.isFetched, settlement, actions.compute]);

  const handlePad = useCallback((next: string[], nextSize: { width: number; height: number }) => { setPaths(next); setSize(nextSize); }, []);
  const handleDrawing = useCallback((v: boolean) => setDrawing(v), []);
  useSigningLock(drawing);
  const subtitle = [vehicle ? displayName(vehicle) : '', customer?.nomComplet ?? ''].filter(Boolean).join(' · ');
  const locked = !!settlement?.validatedAt;
  const caution = deposit?.montantBloque ?? rental?.cautionMontant ?? 0;

  function lineTitle(line: SettlementLine): string {
    if (line.kind === 'dommage') {
      const parsed = parseDamageLabel(line.label);
      return parsed ? `${t(`inspection.analysis.zonesLabel.${parsed.zone}`)} — ${t(`inspectionManual.types.${parsed.type}`)}` : t('retour.retenue.kinds.dommage');
    }
    if (line.kind === 'equipement') return `${t('retour.retenue.kinds.equipement')} : ${equipmentName({ key: line.label, label: (DEFAULT_EQUIPMENT_KEYS as readonly string[]).includes(line.label) ? null : line.label }, t)}`;
    return t(`retour.retenue.kinds.${line.kind}`);
  }
  function lineBasis(line: SettlementLine): string {
    const b = describeBasis(line.basis);
    if (!b) return '';
    const p: Record<string, string | number> = { ...b.params };
    if (b.key === 'retour.basis.grid') { p.category = t(`retour.categories.${b.params.category}`); p.severity = t(`retour.etat.severities.${b.params.severity}`); }
    if (b.key === 'retour.basis.tariffSigned' || b.key === 'retour.basis.tariffAgency') {
      p.group = t(`retour.tariff.groups.${b.params.group}`); p.severity = t(`retour.etat.severities.${b.params.severity}`);
      p.base = Number(b.params.base).toLocaleString('fr-FR'); p.coef = String(b.params.coef).replace('.', ','); p.amount = Number(b.params.amount).toLocaleString('fr-FR');
    }
    if (b.key === 'retour.basis.clean') p.level = t(`retour.levels.${b.params.level}`);
    return t(b.key, p);
  }

  function open(line: SettlementLine, mode: 'adjust' | 'remove' | 'restore') {
    setEditing({ line, mode });
    setAmount(String(line.amount));
    setReasonCode(null);
    setReasonText('');
  }
  const original = editing ? (editing.line.adjustedFrom ?? editing.line.amount) : 0;
  const amountValue = Number(amount.replace(',', '.'));
  const editReady = !editing ? false
    : editing.mode === 'adjust' ? Number.isFinite(amountValue) && amountValue >= 0 && amountValue <= original && reasonIsComplete(reasonCode, reasonText)
    : editing.mode === 'remove' ? reasonIsComplete(reasonCode, reasonText)
    : reasonText.trim().length >= 3 || !editing.line.uncertain || editing.line.removed;
  async function submitEdit() {
    if (!editing || !editReady) return;
    try {
      await actions.line.mutateAsync({ lineId: editing.line.id, action: editing.mode, amount: editing.mode === 'adjust' ? amountValue : undefined, reasonCode: editing.mode === 'restore' ? null : reasonCode, reasonText });
      setEditing(null);
    } catch (cause) { Alert.alert(t('common.appName'), `${t('retour.retenue.error')}\n(${errorDetail(cause)})`); }
  }
  async function accept(line: SettlementLine) {
    setBusyLine(line.id);
    try { await actions.line.mutateAsync({ lineId: line.id, action: 'accept' }); }
    catch (cause) { Alert.alert(t('common.appName'), `${t('retour.retenue.error')}\n(${errorDetail(cause)})`); }
    finally { setBusyLine(null); }
  }
  /** La preuve s'ouvre tout de suite ; les photos arrivent (en parallèle) dans la fenêtre elle-même. */
  function showProof(line: SettlementLine) {
    if (line.findingId) setProof({ title: lineTitle(line), findingId: line.findingId });
  }
  const reasonLabel = (code: string | null) => (code ? t(`retour.reasons.${code}`) : '');
  /** Rapport PDF (photos avant/après, lignes, signature) → stockage → lien de 48 heures scellé par le serveur → WhatsApp. */
  async function sendReport() {
    if (!settlement || !rental || !retour) return;
    setSending(true);
    let step = 'photos';
    try {
      const findings = await listFindings(retour.id);
      const damages = await Promise.all(settlement.lines.filter((l) => l.kind === 'dommage' && l.enabled).map(async (l) => {
        const finding = findings.find((f) => f.id === l.findingId);
        const pair = await loadBeforeAfter(finding?.photoId ?? null, departInspection && !departInspection.skipped ? departInspection.id : null).catch(() => ({ before: null, after: null }));
        const fmt = (iso: string | undefined) => (iso ? `${new Date(iso).toLocaleString('fr-FR', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'Africa/Casablanca' })} (heure du Maroc)` : null);
        return { title: lineTitle(l), severity: t(`retour.etat.severities.${finding?.gravite ?? 'leger'}`), beforeUrl: pair.before?.url ?? null, beforeAt: fmt(pair.before?.at), afterUrl: pair.after?.url ?? null, afterAt: fmt(pair.after?.at) };
      }));
      const labels = Object.fromEntries(['title', 'vehicle', 'customer', 'rental', 'period', 'damages', 'lines', 'retained', 'returned', 'due', 'before', 'after', 'signedBy', 'noLines', 'kmLabel', 'fuelLabel', 'generatedAt', 'sealNote'].map((k) => [k, t(`retour.report.${k}`)])) as Parameters<typeof buildReportHtml>[0]['labels'];
      const html = buildReportHtml({
        rtl: false, agencyName: agencyQuery.data?.agencyName ?? '', vehicle: vehicle ? displayName(vehicle) : '', plate: vehicle?.immatriculation ?? '', customer: customer?.nomComplet ?? '', rentalNumber: rental.numero,
        period: `${new Date(rental.dateDebutPrevue).toLocaleDateString('fr-FR', { timeZone: 'Africa/Casablanca' })} → ${new Date(rental.dateFinPrevue).toLocaleDateString('fr-FR', { timeZone: 'Africa/Casablanca' })}`,
        damages, lines: settlement.lines.map((l) => ({ title: lineTitle(l), basis: lineBasis(l), amount: money(l.amount), enabled: l.enabled })),
        retained: money(settlement.totalRetained), returned: money(settlement.totalReturned), due: settlement.amountDue > 0 ? money(settlement.amountDue) : null,
        km: `${departInspection?.kilometrage ?? rental.kmDepart ?? '—'} → ${retour.kilometrage ?? '—'}`, fuel: `${departInspection?.fuelEighths ?? '—'}/8 → ${retour.fuelEighths ?? '—'}/8`,
        clientSigned: settlement.clientSignedAt ? `${new Date(settlement.clientSignedAt).toLocaleString('fr-FR', { timeZone: 'Africa/Casablanca' })} (heure du Maroc)` : null, generatedAt: `${new Date().toLocaleString('fr-FR', { timeZone: 'Africa/Casablanca' })} (heure du Maroc)`, labels,
      });
      step = 'pdf';
      const { uri } = await Print.printToFileAsync({ html, base64: false });
      const path = `${rental.agencyId}/settlements/${rental.id}/rapport-${Date.now()}.pdf`;
      step = 'envoi';
      await uploadFile('contract-pdfs', path, uri, 'application/pdf');
      step = 'scellage';
      await setSettlementReport(settlement.id, path);
      step = 'lien';
      const link = await createReportLink(settlement.id);
      await Linking.openURL(whatsappLink(customer?.telephone, t('retour.report.whatsapp', { customer: customer?.nomComplet ?? '', link: link.url })));
    } catch (cause) {
      // L'étape et la cause permettent de savoir ce qui ne va pas (ex. « lien : http_404 » = fonction non déployée).
      Alert.alert(t('common.appName'), `${t('retour.report.error')}\n(${step} : ${errorDetail(cause)})`);
    } finally {
      setSending(false);
    }
  }

  async function validate() {
    if (!settlement || !rental) return;
    try {
      if (isSignatureDrawn(paths) && size.width > 0 && !settlement.clientSignedAt) {
        const saved = await saveSettlementSignature(rental.agencyId, rental.id, buildSignature(paths, size.width, size.height));
        await actions.sign.mutateAsync({ settlementId: settlement.id, path: saved.path, sha256: saved.sha256 });
      }
      await actions.validate.mutateAsync(settlement.id);
    } catch { Alert.alert(t('common.appName'), t('retour.retenue.error')); }
  }

  if (!manager) {
    // Réglage de l'agence : l'employé fait le constat, le propriétaire valide la retenue.
    return (
      <SafeAreaView className="flex-1 bg-background" edges={['top', 'left', 'right', 'bottom']}>
        <ReturnHeader current="retenue" subtitle={subtitle} />
        <View className="flex-1 gap-3 p-5">
          <View className="gap-1 rounded-3xl border border-border bg-card p-4">
            <ThemedText type="smallBold">{t('retour.etat.sentToManager')}</ThemedText>
            <ThemedText type="small" themeColor="textSecondary">{t('retour.etat.sentToManagerNote')}</ThemedText>
          </View>
          <Button label={t('retour.etat.continue')} onPress={() => router.push({ pathname: '/retour/[id]/cloture', params: { id } })} />
        </View>
      </SafeAreaView>
    );
  }

  const lateInfo = settlement ? lateCoverage(settlement.lines, caution) : null;
  const retained = settlement?.totalRetained ?? 0;
  const returned = settlement?.totalReturned ?? caution;
  return (
    <SafeAreaView className="flex-1 bg-background" edges={['top', 'left', 'right', 'bottom']}>
      {/* Écran de signature : le glissement depuis le bord (retour) est désactivé, pour ne pas quitter l'écran en signant. */}
      <Stack.Screen options={{ gestureEnabled: false }} />
      <ReturnHeader current="retenue" subtitle={subtitle} />
      {!done ? <View className="flex-1 items-center justify-center p-8"><ThemedText type="small" themeColor="textSecondary" className="text-center">{t('retour.retenue.noRetour')}</ThemedText></View>
      : !settlement ? <View className="flex-1 items-center justify-center"><ActivityIndicator color={Palette.primary} /></View> : (
        <ScrollView contentContainerStyle={{ gap: 14, padding: 20, paddingBottom: 150 }} scrollEnabled={!drawing} keyboardShouldPersistTaps="handled">
          <ThemedText type="subtitle">{t('retour.retenue.title')}</ThemedText>
          <View className="gap-3 rounded-3xl p-4" style={{ backgroundColor: Brand.graphite }}>
            <ThemedText type="small" style={{ color: 'rgba(255,255,255,0.8)' }}>{t('retour.retenue.depositReceived')} · {money(caution)}</ThemedText>
            <View className="flex-row overflow-hidden rounded-full" style={{ height: 10, backgroundColor: 'rgba(255,255,255,0.2)' }}>
              <View style={{ flex: caution > 0 ? retained : 0, backgroundColor: Brand.orange }} />
              <View style={{ flex: caution > 0 ? returned : 1, backgroundColor: '#7BC47F' }} />
            </View>
            <View className="flex-row justify-between">
              <View><ThemedText type="small" style={{ color: Brand.orange, fontSize: 11 }}>{t('retour.retenue.retained')}</ThemedText><ThemedText type="subtitle" style={{ color: '#fff' }}>{money(retained)}</ThemedText></View>
              <View className="items-end"><ThemedText type="small" style={{ color: '#7BC47F', fontSize: 11 }}>{t('retour.retenue.returned')}</ThemedText><ThemedText type="subtitle" style={{ color: '#fff' }}>{money(returned)}</ThemedText></View>
            </View>
          </View>
          {lateInfo ? (
            <View className="gap-1 rounded-3xl p-4" style={{ backgroundColor: '#FFF3EB', borderWidth: 1, borderColor: '#EC7A45' }} accessibilityRole="alert">
              <ThemedText type="smallBold" style={{ color: '#A8431A' }}>
                {lateInfo.covered
                  ? t('retour.retenue.lateCovered', { late: money(lateInfo.late), left: money(lateInfo.left) })
                  : t('retour.retenue.lateNotCovered', { late: money(lateInfo.late), caution: money(lateInfo.caution), due: money(lateInfo.due) })}
              </ThemedText>
            </View>
          ) : null}
          {settlement.departureMissing ? <View className="rounded-2xl p-3" style={{ backgroundColor: Palette.warningSoft }}><ThemedText type="small" style={{ color: Palette.warning }}>{t('retour.retenue.uncertainBanner')}</ThemedText></View> : null}
          {settlement.lines.length === 0 ? <ThemedText type="small" themeColor="textSecondary">{t('retour.retenue.empty')}</ThemedText> : null}
          {settlement.lines.map((line) => {
            const untouched = line.enabled && !line.removed && line.adjustedFrom === null;
            return (
              <View key={line.id} className="gap-2 rounded-3xl border border-border bg-card p-4" style={!line.enabled ? { opacity: 0.6 } : undefined}>
                <View className="flex-row items-start justify-between gap-2">
                  <View className="flex-1 gap-0.5">
                    <ThemedText type="smallBold">{lineTitle(line)}</ThemedText>
                    <ThemedText type="small" themeColor="textSecondary">{lineBasis(line)}</ThemedText>
                    {line.kind === 'dommage' && line.findingId ? (
                      <Pressable onPress={() => showProof(line)} accessibilityRole="button" hitSlop={8}><ThemedText type="small" themeColor="primary">{t('retour.retenue.proof')}</ThemedText></Pressable>
                    ) : null}
                    {line.uncertain && !line.enabled && !line.removed ? <ThemedText type="small" style={{ color: Palette.warning }}>{t('retour.retenue.uncertainLine')}</ThemedText> : null}
                    {line.removed ? <ThemedText type="small" style={{ color: Palette.warning }}>{t('retour.retenue.removedLine', { reason: [reasonLabel(line.removedReasonCode), line.enabledReason && line.enabledReason !== line.removedReasonCode ? line.enabledReason : ''].filter(Boolean).join(' · ') })}</ThemedText> : null}
                    {line.adjustedFrom !== null ? <ThemedText type="small" style={{ color: Palette.warning }}>{t('retour.retenue.adjusted', { from: money(line.adjustedFrom), to: money(line.amount), reason: [reasonLabel(line.adjustReasonCode), line.adjustReason && line.adjustReason !== line.adjustReasonCode ? line.adjustReason : ''].filter(Boolean).join(' · ') })}</ThemedText> : null}
                  </View>
                  <ThemedText type="smallBold" style={!line.enabled ? { textDecorationLine: 'line-through' } : undefined}>{money(line.amount)}</ThemedText>
                </View>
                {!locked ? (
                  <View className="flex-row flex-wrap gap-2">
                    {line.uncertain && !line.enabled && !line.removed ? (
                      <Pressable onPress={() => open(line, 'restore')} accessibilityRole="button" className="rounded-full border border-border px-3 py-2"><ThemedText type="small" themeColor="primary">{t('retour.retenue.enable')}</ThemedText></Pressable>
                    ) : (
                      <>
                        <Pressable onPress={() => void accept(line)} disabled={untouched || busyLine !== null} accessibilityRole="button" accessibilityState={{ selected: untouched }} className="rounded-full px-3 py-2" style={{ backgroundColor: untouched ? Palette.successSoft : undefined, borderWidth: untouched ? 0 : 1, borderColor: Palette.border, opacity: untouched ? 1 : 0.9 }}>
                          {busyLine === line.id ? <ActivityIndicator size="small" color={Palette.primary} /> : <ThemedText type="small" style={{ color: untouched ? Palette.success : Palette.primary }}>{untouched ? `✓ ${t('retour.retenue.accept')}` : t('retour.retenue.accept')}</ThemedText>}
                        </Pressable>
                        <Pressable onPress={() => open(line, 'adjust')} accessibilityRole="button" className="rounded-full border border-border px-3 py-2"><ThemedText type="small" themeColor="primary">{t('retour.retenue.modify')}</ThemedText></Pressable>
                        <Pressable onPress={() => open(line, 'remove')} disabled={line.removed} accessibilityRole="button" className="rounded-full border border-border px-3 py-2" style={{ opacity: line.removed ? 0.4 : 1 }}><ThemedText type="small" style={{ color: Palette.error }}>{t('retour.retenue.removeLine')}</ThemedText></Pressable>
                      </>
                    )}
                  </View>
                ) : null}
              </View>
            );
          })}
          {settlement.amountDue > 0 ? (
            <View className="gap-1 rounded-3xl border p-4" style={{ borderColor: Palette.error }}>
              <View className="flex-row justify-between"><ThemedText type="smallBold" style={{ color: Palette.error }}>{t('retour.retenue.due')}</ThemedText><ThemedText type="smallBold" style={{ color: Palette.error }}>{money(settlement.amountDue)}</ThemedText></View>
              <ThemedText type="small" themeColor="textSecondary">{t('retour.retenue.dueNote')}</ThemedText>
            </View>
          ) : null}
          <View className="gap-2">
            <ThemedText type="smallBold">{t('retour.retenue.clientSaw')}</ThemedText>
            {settlement.clientSignedAt ? <ThemedText type="small" style={{ color: Palette.success }}>✓ {t('retour.retenue.clientSigned')}</ThemedText> : !locked ? (
              <View style={{ height: 150 }}>
                <SignaturePad height={150} clearLabel={t('retour.retenue.clear')} placeholder={t('retour.retenue.clientSaw')} onChange={handlePad} onDrawingChange={handleDrawing} />
              </View>
            ) : null}
          </View>
        </ScrollView>
      )}
      <View className="absolute bottom-0 left-0 right-0 gap-2 border-t border-border bg-background px-4 pb-6 pt-3">
        {settlement ? <Button variant="secondary" icon="logo-whatsapp" label={t('retour.report.send')} loadingLabel={t('retour.report.sending')} loading={sending} onPress={sendReport} /> : null}
        {locked ? (
          <>
            <ThemedText type="small" className="text-center" style={{ color: Palette.success }}>✓ {t('retour.retenue.validated')} · {t('retour.retenue.validatedNote', { returned: money(returned), retained: money(retained) })}</ThemedText>
            <Button label={t('retour.etat.continue')} onPress={() => router.push({ pathname: '/retour/[id]/cloture', params: { id } })} />
          </>
        ) : (
          <Button label={t('retour.retenue.validate', { amount: returned.toLocaleString('fr-FR', { maximumFractionDigits: 2 }) })} loadingLabel={t('retour.retenue.validating')} loading={actions.validate.isPending || actions.sign.isPending} disabled={!settlement || !(settlement.clientSignedAt || (isSignatureDrawn(paths) && size.width > 0))} onPress={validate} />
        )}
      </View>

      <Modal visible={editing !== null} transparent animationType="slide" onRequestClose={() => setEditing(null)}>
        <View className="flex-1 justify-end bg-black/40">
          <ScrollView keyboardShouldPersistTaps="handled" style={{ maxHeight: '88%' }} contentContainerStyle={{ flexGrow: 1, justifyContent: 'flex-end' }}>
            <View className="gap-3 rounded-t-3xl bg-background p-5 pb-8">
              <ThemedText type="subtitle">{editing?.mode === 'adjust' ? t('retour.retenue.adjustTitle') : editing?.mode === 'remove' ? t('retour.retenue.removeTitle') : t('retour.retenue.enableTitle')}</ThemedText>
              {editing ? <ThemedText type="small" themeColor="textSecondary">{lineTitle(editing.line)}</ThemedText> : null}
              {editing?.mode === 'adjust' ? (
                <>
                  <TextInput value={amount} onChangeText={(v) => setAmount(v.replace(/[^\d.,]/g, ''))} keyboardType="decimal-pad" placeholder={t('retour.retenue.amount')} placeholderTextColor={Palette.textSecondary} className="rounded-xl border border-border px-3 py-3" />
                  <ThemedText type="small" themeColor="textSecondary">{t('retour.retenue.maxAmount', { max: money(original) })}</ThemedText>
                </>
              ) : null}
              {editing && editing.mode !== 'restore' ? (
                <View className="gap-2">
                  <ThemedText type="smallBold">{t('retour.retenue.reasonTitle')}</ThemedText>
                  {ADJUST_REASONS.map((code) => (
                    <Pressable key={code} onPress={() => setReasonCode(code)} accessibilityRole="radio" accessibilityState={{ selected: reasonCode === code }} className="flex-row items-center gap-3 rounded-2xl border border-border px-3 py-3" style={reasonCode === code ? { borderColor: Brand.orange } : undefined}>
                      <View style={{ width: 18, height: 18, borderRadius: 9, borderWidth: 2, borderColor: reasonCode === code ? Brand.orange : Palette.border, backgroundColor: reasonCode === code ? Brand.orange : 'transparent' }} />
                      <ThemedText type="small">{t(`retour.reasons.${code}`)}</ThemedText>
                    </Pressable>
                  ))}
                </View>
              ) : null}
              <TextInput value={reasonText} onChangeText={setReasonText} placeholder={reasonCode === 'autre' || editing?.mode === 'restore' ? t('retour.retenue.reasonTextRequired') : t('retour.retenue.reasonTextOptional')} placeholderTextColor={Palette.textSecondary} className="rounded-xl border border-border px-3 py-3" />
              <Button label={t('retour.retenue.save')} disabled={!editReady} loading={actions.line.isPending} onPress={submitEdit} />
              <Button variant="secondary" label={t('common.cancel')} onPress={() => setEditing(null)} />
            </View>
          </ScrollView>
        </View>
      </Modal>

      {proof ? <ProofSheet title={proof.title} findingId={proof.findingId} departInspectionId={departInspection && !departInspection.skipped ? departInspection.id : null} onClose={() => setProof(null)} /> : null}
    </SafeAreaView>
  );
}

/** Écran du parcours : n'est montré que pour une location dans le bon état (sinon retour à la fiche de la location). */
export default function Route() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return (
    <RentalGate id={id} allowed={['en_cours', 'terminee']}>
      <ReturnSettlementScreen />
    </RentalGate>
  );
}
