// Carte des dommages : l'IA PROPOSE, l'humain DÉCIDE (confirmer, ou écarter avec une raison), puis « Valider l'état ».
// Aucun montant n'est affiché ici : un employé ne voit jamais de prix.
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, ScrollView, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Button } from '@/components/form';
import { ThemedText } from '@/components/themed-text';
import { Brand, Palette } from '@/constants/theme';
import { useLanguage } from '@/i18n/use-language';

import { decideFinding, getInspectionReadings, listFindings, listVehicleDamages, validateState, type FindingV2, type VehicleDamageV2 } from './v2-api';
import { getSupabase } from '@/lib/supabase';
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

  const load = useCallback(async () => {
    try {
      const { data } = await getSupabase().from('inspections').select('vehicle_id, agency_id').eq('id', inspectionId).single();
      setAgencyId((data as { agency_id: string }).agency_id);
      const [f, r, k] = await Promise.all([listFindings(inspectionId), getInspectionReadings(inspectionId), listVehicleDamages((data as { vehicle_id: string }).vehicle_id)]);
      setFindings(f);
      setReadings(r);
      setKnown(k);
    } finally {
      setLoading(false);
    }
  }, [inspectionId]);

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
      if (returnTo) router.replace(returnTo as never);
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

        <ThemedText type="smallBold">{fresh.length ? t('inspectionMap.newTitle', { count: fresh.length }) : t('inspectionMap.noneNew')}</ThemedText>
        {fresh.map((f) => (
          <View key={f.id} className="gap-2 rounded-2xl border border-border bg-card p-4">
            <ThemedText type="smallBold">{label('inspection.analysis.zonesLabel', f.zone)} — {label('inspection.analysis.types', f.type)} ({t(`inspectionMap.gravite.${f.gravite}`)})</ThemedText>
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
              <Button variant="secondary" icon="camera-outline" label={t('inspectionMap.addCloseup')} onPress={() => router.push({ pathname: '/inspection/gros-plan', params: { inspectionId, agencyId, findingId: f.id } })} />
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
