// Carte des dommages : l'IA PROPOSE, l'humain DÉCIDE (confirmer, ou écarter avec une raison), puis « Valider l'état ».
// Aucun montant n'est affiché ici : un employé ne voit jamais de prix.
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Image, ScrollView, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Button, Segmented } from '@/components/form';
import { ThemedText } from '@/components/themed-text';
import { Brand, Palette } from '@/constants/theme';
import { useLanguage } from '@/i18n/use-language';

import { useQuery } from '@tanstack/react-query';

import { loadBeforeAfter } from '@/features/return/api';
import { summarizeFindings } from '@/features/return/flow';

import { decideFinding, getInspectionReadings, listFindings, listVehicleDamages, updateFindingSeverity, validateState, type FindingV2, type VehicleDamageV2 } from './v2-api';
import { getSupabase } from '@/lib/supabase';
import { closeupAdvice } from './closeup-advice';
import { FindingPhoto } from './finding-photo';
import { useEvidenceSync } from './use-evidence-sync';

type Props = { inspectionId: string; type: string; returnTo?: string };

export function MapScreen({ inspectionId, type, returnTo }: Props) {
  const { t } = useLanguage();
  const [loading, setLoading] = useState(true);
  const [findings, setFindings] = useState<FindingV2[]>([]);
  const [known, setKnown] = useState<VehicleDamageV2[]>([]);
  const [readings, setReadings] = useState<Awaited<ReturnType<typeof getInspectionReadings>> | null>(null);
  const [dismissing, setDismissing] = useState<string | null>(null);
  const [reason, setReason] = useState('');
  const [validating, setValidating] = useState(false);
  const [error, setError] = useState(false);
  const [agencyId, setAgencyId] = useState('');
  const [departInfo, setDepartInfo] = useState<{ id: string; signed: boolean; startedAt: string | null } | null>(null);

  const load = useCallback(async () => {
    try {
      const { data } = await getSupabase().from('inspections').select('vehicle_id, agency_id, rental_id').eq('id', inspectionId).single();
      setAgencyId((data as { agency_id: string }).agency_id);
      const rentalId = (data as { rental_id: string | null }).rental_id;
      if (type === 'retour' && rentalId) {
        const { data: dep } = await getSupabase().from('inspections').select('id, etat, started_at, skipped').eq('rental_id', rentalId).in('type', ['depart', 'reference']).order('created_at', { ascending: false }).limit(1).maybeSingle();
        const d = dep as { id: string; etat: string | null; started_at: string | null; skipped: boolean } | null;
        setDepartInfo(d && !d.skipped ? { id: d.id, signed: d.etat === 'signee', startedAt: d.started_at } : null);
      }
      const [f, r, k] = await Promise.all([listFindings(inspectionId), getInspectionReadings(inspectionId), listVehicleDamages((data as { vehicle_id: string }).vehicle_id)]);
      setFindings(f);
      setReadings(r);
      setKnown(k);
    } finally {
      setLoading(false);
    }
  }, [inspectionId, type]);

  // Lecture asynchrone du serveur au premier affichage ; puis à chaque retour sur l'écran (après un gros plan).
  useEffect(() => { void load(); }, [load]);
  useFocusEffect(useCallback(() => { void load(); }, [load]));
  const { pending: uploading } = useEvidenceSync(inspectionId, load);

  const label = (prefix: string, value: string) => { const key = `${prefix}.${value}`; const text = t(key); return text === key ? value : text; };
  const fresh = findings.filter((f) => !f.matchesDamageId);
  const pending = fresh.filter((f) => f.decision === 'propose');
  const missingCloseups = fresh.filter((f) => f.decision === 'confirme' && !f.closeupPhotoId);

  async function decide(id: string, decision: 'confirme' | 'ecarte', why?: string) {
    try {
      await decideFinding(id, decision, why);
      setDismissing(null);
      setReason('');
      await load();
    } catch {
      setError(true);
    }
  }

  async function validate() {
    setValidating(true);
    setError(false);
    try {
      await validateState(inspectionId);
      // `dismissTo` revient à l'écran d'origine déjà dans la pile (« état » du départ ou du retour) au lieu d'en ajouter une 2e copie.
      if (returnTo) router.dismissTo(returnTo as never);
      else router.dismissAll();
    } catch {
      setError(true);
      setValidating(false);
    }
  }

  if (loading) return <SafeAreaView className="flex-1 items-center justify-center bg-background"><ActivityIndicator /></SafeAreaView>;

  return (
    <SafeAreaView className="flex-1 bg-background">
      <ScrollView contentContainerStyle={{ padding: 20, gap: 14 }} keyboardShouldPersistTaps="handled">
        <ThemedText type="subtitle">{t('inspectionMap.title')}</ThemedText>
        <ThemedText type="small">{type === 'retour' ? t('inspectionMap.subtitleRetour') : t('inspectionMap.subtitleDepart')}</ThemedText>
        {readings?.plateMatch === false ? <ThemedText type="smallBold" style={{ color: '#C0392B' }}>{t('inspectionMap.plateMismatch')}</ThemedText> : null}
        {readings?.manual ? <ThemedText type="small">{t('inspectionMap.manualNote')}</ThemedText> : null}

        {type === 'retour' ? (
          <View className="gap-2">
            {departInfo ? <ThemedText type="small" themeColor="textSecondary">{t('retour.etat.comparedWith', { date: departInfo.startedAt ? new Date(departInfo.startedAt).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' }) : '—' })}</ThemedText> : <View className="rounded-2xl p-3" style={{ backgroundColor: Palette.warningSoft }}><ThemedText type="small" style={{ color: Palette.warning }}>{t('retour.etat.noDeparture')}</ThemedText></View>}
            <View className="flex-row flex-wrap gap-2">
              {(['fresh', 'known', 'toVerify'] as const).map((k) => {
                const count = summarizeFindings(findings)[k];
                return count > 0 || k === 'fresh' ? <View key={k} className="rounded-full border border-border bg-card px-3 py-1"><ThemedText type="small">{t(`retour.etat.chips.${k}`, { count })}</ThemedText></View> : null;
              })}
            </View>
          </View>
        ) : null}
        {pending.length > 0 ? (
          <View className="gap-1 rounded-2xl border border-border bg-card p-4">
            <ThemedText type="smallBold">{t('inspectionMap.reportTitle', { count: pending.length })}</ThemedText>
            <ThemedText type="small" themeColor="textSecondary">{t('inspectionMap.reportIntro')}</ThemedText>
          </View>
        ) : null}
        <ThemedText type="smallBold">{fresh.length ? t('inspectionMap.newTitle', { count: fresh.length }) : t('inspectionMap.noneNew')}</ThemedText>
        {fresh.map((f) => (
          <View key={f.id} className="gap-2 rounded-2xl border border-border bg-card p-4">
            <ThemedText type="smallBold">{label('inspection.analysis.zonesLabel', f.zone)} — {label('inspection.analysis.types', f.type)} ({t(`inspectionMap.gravite.${f.gravite}`)})</ThemedText>
            {type !== 'retour' && f.photoId ? <FindingPhoto photoId={f.photoId} bbox={f.bbox} /> : null}
            {type === 'retour' && f.photoId ? <FindingCompare photoId={f.photoId} departId={departInfo?.id ?? null} signed={departInfo?.signed ?? false} /> : null}
            {type === 'retour' && f.decision !== 'ecarte' ? <Segmented label={t('retour.etat.severity')} options={(['leger', 'modere', 'grave'] as const).map((g) => ({ value: g, label: t(`retour.etat.severities.${g}`) }))} value={f.gravite} onChange={(g) => { void updateFindingSeverity(f.id, g).then(load); }} /> : null}
            {f.manual ? <ThemedText type="smallBold" style={{ color: Brand.orange }}>✍ {t('inspectionManual.badge')}</ThemedText> : <ThemedText type="small">{t('inspectionMap.confidence', { pct: Math.round(f.confidence * 100) })}{f.toVerify ? ` · ${t('inspectionMap.toVerify')}` : ''}</ThemedText>}
            {f.decision === 'propose' && dismissing !== f.id ? (
              <View className="flex-row gap-3">
                <View style={{ flex: 1 }}><Button label={t('inspectionMap.confirm')} onPress={() => void decide(f.id, 'confirme')} /></View>
                <View style={{ flex: 1 }}><Button variant="secondary" label={t('inspectionMap.dismiss')} onPress={() => { setDismissing(f.id); setReason(''); }} /></View>
              </View>
            ) : null}
            {dismissing === f.id ? (
              <View className="gap-2">
                <ThemedText type="small">{t('inspectionMap.reasonTitle')}</ThemedText>
                <TextInput value={reason} onChangeText={setReason} placeholder={t('inspectionMap.reasonPlaceholder')} placeholderTextColor={Palette.textMuted ?? '#888'} className="rounded-xl border border-border px-3 py-3" />
                <Button label={t('inspectionMap.reasonConfirm')} disabled={reason.trim().length < 3} onPress={() => void decide(f.id, 'ecarte', reason.trim())} />
              </View>
            ) : null}
            {f.decision !== 'propose' ? <ThemedText type="small">{f.decision === 'confirme' ? t('inspectionMap.confirm') : t('inspectionMap.dismiss')} ✓</ThemedText> : null}
            {f.decision === 'confirme' && !f.closeupPhotoId ? (
              <Button variant="secondary" icon="camera-outline" label={t('inspectionMap.addCloseup')} onPress={() => router.push({ pathname: '/inspection/gros-plan', params: { inspectionId, agencyId, findingId: f.id, ...(f.toVerify ? { pair: '1' } : {}) } })} />
            ) : null}
            {closeupAdvice(f) === 'suggest' ? (
              <View className="gap-2 rounded-xl p-3" style={{ backgroundColor: Palette.warningSoft }}>
                <ThemedText type="small" style={{ color: Palette.warning }}>{t('inspectionMap.suggestCloseup')}</ThemedText>
                <Button variant="secondary" icon="camera-outline" label={t('inspectionMap.addCloseup')} onPress={() => router.push({ pathname: '/inspection/gros-plan', params: { inspectionId, agencyId, findingId: f.id, pair: '1' } })} />
              </View>
            ) : null}
            {f.decision === 'confirme' && f.closeupPhotoId ? <ThemedText type="small">{t('inspectionMap.closeupDone')}</ThemedText> : null}
          </View>
        ))}

        <Button variant="secondary" icon="add-circle-outline" label={t('inspectionManual.addButton')} onPress={() => router.push({ pathname: '/inspection/dommage-manuel', params: { inspectionId, agencyId } })} />

        {known.length ? <ThemedText type="smallBold">{t('inspectionMap.knownTitle', { count: known.length })}</ThemedText> : null}
        {known.map((d) => (
          <ThemedText key={d.id} type="small">{t('inspectionMap.known')} · {label('inspection.analysis.zonesLabel', d.zone)} — {label('inspection.analysis.types', d.type)}</ThemedText>
        ))}

        <View className="gap-1 rounded-2xl border border-border bg-card p-4">
          <ThemedText type="small">{t('inspectionMap.readKm')} : {readings?.kilometrage ?? '—'} km</ThemedText>
          <ThemedText type="small">{t('inspectionMap.readFuel')} : {readings?.fuelEighths ?? '—'}/8</ThemedText>
        </View>

        {pending.length ? <ThemedText type="small">{t('inspectionMap.pending')}</ThemedText> : null}
        {!pending.length && missingCloseups.length ? <ThemedText type="small">{t('inspectionMap.closeupsMissing')}</ThemedText> : null}
        {uploading > 0 ? <ThemedText type="small">{t('inspectionTour.pending', { count: uploading })} · {t('inspectionMap.uploadPending')}</ThemedText> : null}
        {error ? <ThemedText type="small" style={{ color: '#C0392B' }}>{t('inspectionMap.validateError')}</ThemedText> : null}
        <Button label={t('inspectionMap.validate')} loading={validating} loadingLabel={t('inspectionMap.validating')} disabled={pending.length > 0 || missingCloseups.length > 0 || uploading > 0} onPress={() => void validate()} />
        {type === 'depart' ? <ThemedText type="small">{t('inspectionMap.footer')}</ThemedText> : null}
      </ScrollView>
    </SafeAreaView>
  );
}

/** Images avant et après côte à côte, avec la date et l'heure du serveur de chaque inspection. */
function FindingCompare({ photoId, departId, signed }: { photoId: string; departId: string | null; signed: boolean }) {
  const { t } = useLanguage();
  const query = useQuery({ queryKey: ['before-after', photoId, departId], queryFn: () => loadBeforeAfter(photoId, departId) });
  const fmt = (iso: string) => new Date(iso).toLocaleString('fr-FR', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' });
  const data = query.data;
  if (!data) return null;
  return (
    <View className="gap-1">
      <View className="flex-row gap-2">
        <View className="flex-1 gap-1">
          {data.before ? <Image source={{ uri: data.before.url }} style={{ width: '100%', aspectRatio: 4 / 3, borderRadius: 12 }} /> : <View className="items-center justify-center rounded-xl bg-background" style={{ aspectRatio: 4 / 3 }}><ThemedText type="small" themeColor="textSecondary" className="text-center">{t('retour.etat.noPhotoBefore')}</ThemedText></View>}
          {data.before ? <ThemedText type="small" themeColor="textSecondary" style={{ fontSize: 11 }}>{t('retour.etat.before', { date: fmt(data.before.at) })}</ThemedText> : null}
        </View>
        <View className="flex-1 gap-1">
          {data.after ? <Image source={{ uri: data.after.url }} style={{ width: '100%', aspectRatio: 4 / 3, borderRadius: 12 }} /> : null}
          {data.after ? <ThemedText type="small" themeColor="textSecondary" style={{ fontSize: 11 }}>{t('retour.etat.after', { date: fmt(data.after.at) })}</ThemedText> : null}
        </View>
      </View>
      {signed ? <ThemedText type="small" style={{ color: Palette.success }}>{t('retour.etat.absentAtDeparture')}</ThemedText> : null}
    </View>
  );
}
