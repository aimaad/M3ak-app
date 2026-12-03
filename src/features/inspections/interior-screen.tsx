// Intérieur et équipements : 4 photos guidées (tableau de bord, sièges avant/arrière, coffre) + relevés, puis analyse.
import { useQuery } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { ScrollView, Switch, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Button, FormField, Segmented } from '@/components/form';
import { Brand } from '@/constants/theme';
import { getDeparturePolicy } from '@/features/rentals/departure-api';
import { equipmentName } from '@/features/return/flow';
import { useInspectionEquipment } from '@/features/return/settings-hooks';
import { ThemedText } from '@/components/themed-text';
import { useLanguage } from '@/i18n/use-language';

import { ANGLE_OF_INTERIOR, INTERIOR_SHOTS } from '../../../supabase/functions/_shared/inspection-v2';
import type { UseCameraEngine } from './live-capture/engine';
import { StationChips } from './live-capture/station-chips';
import { StationsScreen } from './stations-screen';
import { estimateProgress, expectedAnalysisMs, progressStep } from './analysis-progress';
import { loadEvidenceQueue } from './evidence-queue-storage';
import { ALL_STAGES } from './inspection-stages';
import { effectiveInteriorAngle, INTERIOR_ANGLES, latestRecognizedInterior } from './interior-view';
import { inspectionIssues, redoRoute, stuckUploads, type PhotoIssue } from './photo-issues';
import { useEvidenceSync } from './use-evidence-sync';
import { latestDashboardReading, suggestCleanliness } from './dashboard-reading';
import { equipmentToCheck } from './equipment-to-check';
import { analyseInspection, departureEquipment, inspectionContext, listPhotosV2, saveReadings, setManualMode } from './v2-api';

type Props = { inspectionId: string; agencyId: string; type: string; returnTo?: string; useEngine: UseCameraEngine; withPhotos?: boolean;
  /** Refaire UNE photo depuis le bilan de fin : la série s'ouvre sur cette vue et revient au bilan juste après la prise. */
  retake?: string };

/** Les 4 vues de l'intérieur, dans l'ordre proposé (on peut les prendre dans l'ordre qu'on veut) : voir interior-view.ts. */
const SHOT_OF_ANGLE = Object.fromEntries(INTERIOR_SHOTS.map((shot) => [ANGLE_OF_INTERIOR[shot], shot])) as Record<string, (typeof INTERIOR_SHOTS)[number]>;

export function InteriorScreen({ inspectionId, agencyId, type, returnTo, useEngine, withPhotos = true, retake }: Props) {
  const { t } = useLanguage();
  // Intérieur désactivé par le propriétaire : pas de photos d'intérieur, seulement kilométrage et carburant.
  const [shooting, setShooting] = useState(withPhotos || retake !== undefined);
  const { pending, blocked, syncNow } = useEvidenceSync(inspectionId);
  // Les équipements à contrôler viennent de la liste de l'agence (noms seulement, jamais de prix) : par défaut les 8 essentiels.
  const contextQuery = useQuery({ queryKey: ['inspection-context', inspectionId], queryFn: () => inspectionContext(inspectionId) });
  const context = contextQuery.data ?? null;
  const allEquipment = useInspectionEquipment(agencyId, context?.rentalId).data ?? [];
  // Au retour : seulement ce qui a été remis au départ (on vérifie que cela revient).
  const rentalId = context?.rentalId ?? null;
  const departureQuery = useQuery({ queryKey: ['departure-equipment', rentalId], queryFn: () => departureEquipment(rentalId as string), enabled: type === 'retour' && rentalId !== null });
  const departureLoading = type === 'retour' && rentalId !== null && departureQuery.isPending;
  const equipmentList = departureLoading ? [] : equipmentToCheck(allEquipment, type, departureQuery.data);
  // Parties de l'inspection choisies par le propriétaire (pour savoir quelles photos attendre).
  const stagesQuery = useQuery({ queryKey: ['inspection-stages', agencyId], queryFn: () => getDeparturePolicy(agencyId) });
  const stages = stagesQuery.data ?? ALL_STAGES;
  // null = l'employé n'a pas touché au champ (on montre la valeur lue par l'IA) ; texte (même vide) = c'est SA valeur, elle remplace celle de l'IA.
  const [km, setKm] = useState<string | null>(null);
  const [fuel, setFuel] = useState<string | null>(null);
  // Kilométrage et carburant lus par l'IA sur la photo du tableau de bord : ils PRÉREMPLISSENT le formulaire (l'employé vérifie et corrige).
  // Tant que la photo n'est pas analysée, on réessaie toutes les 3 secondes.
  const reviewQuery = useQuery({
    queryKey: ['inspection-review', inspectionId],
    queryFn: async () => { const [photos, queue] = await Promise.all([listPhotosV2(inspectionId), loadEvidenceQueue()]); return { photos, queue, reading: latestDashboardReading(photos), clean: suggestCleanliness(photos) }; },
    refetchInterval: 3000,
  });
  const review = reviewQuery.data ?? null;
  const reading = review?.reading ?? null;
  const suggested = review?.clean ?? { exterior: null, interior: null };
  // Bilan des photos : refusées par le serveur ou manquantes, à refaire AVANT l'analyse (l'employé a pu enchaîner les étapes pendant l'envoi).
  const issues: PhotoIssue[] = review ? inspectionIssues({ photos: review.photos, queue: review.queue, inspectionId, stages, withInteriorPhotos: withPhotos }) : [];
  const stuck = review ? stuckUploads(review.queue, inspectionId) : 0;
  const sending = pending > 0 || blocked > 0;
  const kmText = km !== null ? km : reading?.km != null ? String(reading.km) : '';
  const fuelValue = fuel ?? (reading?.fuel != null ? String(reading.fuel) : null);
  const [clean, setClean] = useState<'propre' | 'sale' | 'tres_sale' | null>(null);
  const [smoke, setSmoke] = useState<'oui' | 'non' | null>(null);
  const [cleanExt, setCleanExt] = useState<'propre' | 'sale' | 'tres_sale' | null>(null);
  const cleanValue = clean ?? suggested.interior;
  const cleanExtValue = cleanExt ?? suggested.exterior;
  // Équipements constatés : tout est « présent » par défaut, on décoche ce qui manque (inscrit au contrat, base de la facturation au retour).
  const [missing, setMissing] = useState<string[]>([]);
  const [showError, setShowError] = useState(false);
  const [analysing, setAnalysing] = useState(false);
  // Progression estimée de l'analyse : enregistrement des relevés, puis analyse (durée inconnue : le pourcentage est une estimation).
  const [saving, setSaving] = useState(false);
  const [analysisElapsed, setAnalysisElapsed] = useState(0);
  const [failed, setFailed] = useState(false);
  const [failCode, setFailCode] = useState<string | null>(null);
  const [expired, setExpired] = useState(false);
  // L'employé a demandé l'analyse avant la fin de l'envoi : elle démarre toute seule dès que tout est envoyé et qu'aucune photo n'est à refaire.
  const [autoAnalyse, setAutoAnalyse] = useState(false);

  async function analyse(manual: boolean) {
    const kmValue = Number(kmText);
    if (!kmText || Number.isNaN(kmValue)) { setShowError(true); return; }
    if (departureLoading) return; // la liste des équipements remis au départ n'est pas encore chargée
    setAnalysing(true);
    setSaving(true);
    setAnalysisElapsed(0);
    setFailed(false);
    setFailCode(null);
    setExpired(false);
    try {
      await syncNow();
      await saveReadings(inspectionId, { kilometrage: kmValue, fuelEighths: fuelValue === null ? null : Number(fuelValue), cleanlinessInterior: withPhotos ? cleanValue : null, cleanlinessExterior: cleanExtValue,
        // Intérieur désactivé : rien n'a été contrôlé, on n'affirme donc rien (ni équipements « présents », ni fumée).
        equipment: withPhotos ? Object.fromEntries(equipmentList.map((item) => [item.key, missing.includes(item.key) ? 'missing' : 'present'])) : null,
        smokeOdor: withPhotos && smoke !== null ? smoke === 'oui' : null });
      setSaving(false);
      if (manual) await setManualMode(inspectionId);
      else {
        const outcome = await analyseInspection(inspectionId);
        if (!outcome.ok) { setFailed(true); setFailCode(outcome.error ?? null); setExpired(outcome.error === 'access_expired'); setAnalysing(false); return; }
      }
      router.replace({ pathname: '/inspection/carte', params: { inspectionId, type, ...(returnTo ? { returnTo } : {}) } });
    } catch {
      setFailed(true);
      setFailCode('save');
      setAnalysing(false);
    }
  }

  useEffect(() => {
    if (!analysing || saving) return;
    const started = Date.now();
    const timer = setInterval(() => setAnalysisElapsed(Date.now() - started), 300);
    return () => clearInterval(timer);
  }, [analysing, saving]);
  const percent = estimateProgress({ saving, analysisElapsedMs: analysisElapsed, expectedMs: expectedAnalysisMs(review?.photos.length ?? 0) });

  /** « Analyser » : tout de suite si tout est envoyé ; sinon l'analyse démarre dès la fin de l'envoi. */
  function requestAnalyse() {
    const kmValue = Number(kmText);
    if (!kmText || Number.isNaN(kmValue)) { setShowError(true); return; }
    if (sending) setAutoAnalyse(true);
    else void analyse(false);
  }

  const readyToAnalyse = autoAnalyse && !sending && issues.length === 0 && !analysing && !failed && review !== null;
  useEffect(() => {
    if (!readyToAnalyse) return;
    const timer = setTimeout(() => void analyse(false), 0);
    return () => clearTimeout(timer);
    // `analyse` est recréée à chaque rendu : seul le passage à « tout est envoyé » doit déclencher l'analyse.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [readyToAnalyse]);

  /** Refaire UNE photo : l'écran de prise de vue s'ouvre directement sur cet élément et revient ici juste après. */
  function redo(issue: PhotoIssue) {
    if (!context) return;
    router.push({ pathname: redoRoute(issue), params: { inspectionId, agencyId, type, vehicleId: context.vehicleId, rentalId: context.rentalId ?? '', photos: '1', retake: issue.angle, ...(returnTo ? { returnTo } : {}) } });
  }
  const issueName = (issue: PhotoIssue) => (issue.stage === 'body' ? t(`liveCapture.angles.${issue.angle}`) : issue.stage === 'wheels' ? t(`inspectionWheels.wheels.${issue.angle}`) : t(`inspectionInterior.short.${SHOT_OF_ANGLE[issue.angle]}`));

  if (shooting) {
    const nameOf = (angle: string) => t(`inspectionInterior.short.${SHOT_OF_ANGLE[angle]}`);
    return (
      <StationsScreen
        inspectionId={inspectionId}
        agencyId={agencyId}
        kind="interior"
        items={INTERIOR_ANGLES}
        title={t('inspectionInterior.title')}
        nameOf={nameOf}
        hintOf={(angle) => t(`inspectionInterior.hints.${SHOT_OF_ANGLE[angle]}`)}
        missingText={(list) => t('inspectionInterior.missing', { list })}
        analysingText={t('inspectionInterior.analysingPhoto')}
        allDoneTitle={t('inspectionInterior.allDone')}
        allDoneHint={t('inspectionInterior.allDoneHint')}
        nextLabel={t('inspectionInterior.next')}
        onNext={() => setShooting(false)}
        renderPicker={({ covered, provisional, current, size, onPick }) => (
          <StationChips items={INTERIOR_ANGLES} covered={covered} provisional={provisional} current={current} nameOf={nameOf} width={size > 120 ? 220 : 150} onPick={onPick} stateLabel={(angle, state) => `${nameOf(angle)} : ${t(`inspectionInterior.state.${state}`)}`} />
        )}
        useEngine={useEngine}
        retake={retake}
        effectiveAngle={effectiveInteriorAngle}
        recognizedAngle={latestRecognizedInterior}
        recognizedText={(name) => t('inspectionInterior.lastRecognized', { view: name })}
      />
    );
  }

  return (
    <SafeAreaView className="flex-1 bg-background">
      <ScrollView contentContainerStyle={{ padding: 20, gap: 18 }} keyboardShouldPersistTaps="handled">
        <ThemedText type="subtitle">{t('inspectionInterior.title')}</ThemedText>
        <FormField label={t('inspectionInterior.kilometrage')} value={kmText} onChangeText={setKm} thousands unit="km" keyboardType="number-pad" error={kmText ? undefined : t('inspectionInterior.kmRequired')} showError={showError} aiRead={km === null && reading?.km != null} />
        {reading && (km === null || fuel === null) ? <ThemedText type="small" style={{ color: Brand.orange }}>{t('inspectionInterior.readHint', { km: reading.km != null ? reading.km.toLocaleString('fr-FR') : '—', fuel: reading.fuel != null ? `${reading.fuel}/8` : '—' })}</ThemedText> : null}
        <Segmented
          label={t('inspectionInterior.fuel')}
          options={['0', '1', '2', '3', '4', '5', '6', '7', '8'].map((v) => ({ value: v, label: v }))}
          value={fuelValue}
          onChange={setFuel}
        />
        {withPhotos ? (
          <Segmented
          label={t('inspectionInterior.cleanliness')}
          options={[{ value: 'propre', label: t('inspectionInterior.clean') }, { value: 'sale', label: t('inspectionInterior.dirty') }, { value: 'tres_sale', label: t('inspectionInterior.veryDirty') }]}
          value={cleanValue}
          onChange={setClean}
        />
        ) : null}
        <Segmented
          label={t('inspectionInterior.cleanlinessExterior')}
          options={[{ value: 'propre', label: t('inspectionInterior.clean') }, { value: 'sale', label: t('inspectionInterior.dirty') }, { value: 'tres_sale', label: t('inspectionInterior.veryDirty') }]}
          value={cleanExtValue}
          onChange={setCleanExt}
        />
        {(clean === null && suggested.interior) || (cleanExt === null && suggested.exterior) ? <ThemedText type="small" style={{ color: Brand.orange }}>{t('inspectionInterior.suggestedHint')}</ThemedText> : null}
        {withPhotos ? (
          <>
        <ThemedText type="smallBold">{t('inspectionInterior.equipment')}</ThemedText>
        <ThemedText type="small">{t('inspectionInterior.equipmentHint')}</ThemedText>
        {equipmentList.map((item) => (
          <View key={item.key} className="flex-row items-center justify-between rounded-2xl border border-border bg-card px-4 py-3">
            <ThemedText type="small" style={{ flex: 1 }}>{equipmentName(item, t)}{item.quantity > 1 ? ` × ${item.quantity}` : ''}</ThemedText>
            <Switch value={!missing.includes(item.key)} onValueChange={(present) => setMissing((prev) => (present ? prev.filter((k) => k !== item.key) : [...prev, item.key]))} trackColor={{ true: Brand.orange, false: '#C9CDCE' }} accessibilityLabel={equipmentName(item, t)} />
          </View>
        ))}
        <Segmented
          label={t('inspectionInterior.smoke')}
          options={[{ value: 'non', label: t('inspectionInterior.no') }, { value: 'oui', label: t('inspectionInterior.yes') }]}
          value={smoke}
          onChange={setSmoke}
        />
        <ThemedText type="small">{t('inspectionInterior.smokeNote')}</ThemedText>
          </>
        ) : null}
        {failed ? <ThemedText type="small" style={{ color: '#C0392B' }}>{expired ? t('common.accessExpired') : failCode === 'ai_limit' ? t('inspectionInterior.aiLimit') : `${t('inspectionInterior.analyseFailed')}${failCode ? ` (${failCode})` : ''}`}</ThemedText> : null}
        {issues.length > 0 ? (
          <View className="gap-2 rounded-2xl border border-border bg-card p-4">
            <ThemedText type="smallBold" style={{ color: '#C0392B' }}>{t('inspectionInterior.review.title', { count: issues.length })}</ThemedText>
            <ThemedText type="small">{t('inspectionInterior.review.hint')}</ThemedText>
            {issues.map((issue) => (
              <View key={`${issue.stage}:${issue.angle}`} className="flex-row items-center justify-between gap-3">
                <ThemedText type="small" style={{ flex: 1 }}>{issueName(issue)} · {issue.kind === 'refused' ? t('inspectionInterior.review.refused', { reason: t(`inspectionTour.reasons.${issue.reason ?? 'blurry'}`) }) : t('inspectionInterior.review.missing')}</ThemedText>
                <Button variant="secondary" label={t('inspectionInterior.review.redo')} disabled={!context} onPress={() => redo(issue)} />
              </View>
            ))}
          </View>
        ) : null}
        {stuck > 0 ? (
          <View className="gap-2 rounded-2xl border border-border bg-card p-4">
            <ThemedText type="small" style={{ color: '#C0392B' }}>{t('inspectionTour.blocked', { count: stuck })}</ThemedText>
            <Button variant="secondary" label={t('liveCapture.send.retry')} onPress={() => void syncNow()} />
          </View>
        ) : null}
        {sending ? <ThemedText type="small" style={{ color: Brand.orange }}>{autoAnalyse ? t('inspectionInterior.review.willStart', { count: pending }) : t('inspectionInterior.review.sending', { count: pending })}</ThemedText> : null}
        {analysing ? (
          <View accessible accessibilityRole="progressbar" accessibilityValue={{ min: 0, max: 100, now: percent }} className="gap-2 rounded-2xl border border-border bg-card p-4">
            <ThemedText type="smallBold">{t('inspectionInterior.progress.title', { percent })}</ThemedText>
            <View style={{ height: 10, borderRadius: 5, backgroundColor: 'rgba(0,0,0,0.08)', overflow: 'hidden' }}>
              <View style={{ width: `${percent}%`, height: '100%', backgroundColor: Brand.orange }} />
            </View>
            <ThemedText type="small">{t(`inspectionInterior.progress.${progressStep(percent)}`)}</ThemedText>
            <ThemedText type="small" themeColor="textSecondary">{t('inspectionInterior.progress.estimate')}</ThemedText>
          </View>
        ) : (
          <Button
            label={autoAnalyse && sending ? t('inspectionInterior.review.waiting') : sending ? t('inspectionInterior.review.analyseWhenReady') : t('inspectionInterior.analyse')}
            disabled={issues.length > 0 || (autoAnalyse && sending)}
            onPress={requestAnalyse}
          />
        )}
        {issues.length > 0 && !sending ? <Button variant="secondary" label={t('inspectionInterior.review.analyseWithout')} onPress={() => void analyse(false)} /> : null}
        {failed ? <Button variant="secondary" label={t('inspectionInterior.manualContinue')} onPress={() => void analyse(true)} /> : null}
      </ScrollView>
    </SafeAreaView>
  );
}
