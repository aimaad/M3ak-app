// Intérieur et équipements : 4 photos guidées (tableau de bord, sièges avant/arrière, coffre) + relevés, puis analyse.
import { useQuery } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useState } from 'react';
import { ScrollView, Switch, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Button, FormField, Segmented } from '@/components/form';
import { Brand } from '@/constants/theme';
import { equipmentName } from '@/features/return/flow';
import { useInspectionEquipment } from '@/features/return/settings-hooks';
import { ThemedText } from '@/components/themed-text';
import { useLanguage } from '@/i18n/use-language';

import { ANGLE_OF_INTERIOR, INTERIOR_SHOTS } from '../../../supabase/functions/_shared/inspection-v2';
import type { UseCameraEngine } from './live-capture/engine';
import { StationChips } from './live-capture/station-chips';
import { StationsScreen } from './stations-screen';
import { useEvidenceSync } from './use-evidence-sync';
import { latestDashboardReading, suggestCleanliness } from './dashboard-reading';
import { analyseInspection, inspectionRentalId, listPhotosV2, saveReadings, setManualMode } from './v2-api';

type Props = { inspectionId: string; agencyId: string; type: string; returnTo?: string; useEngine: UseCameraEngine; withPhotos?: boolean };

/** Les 4 vues de l'intérieur, dans l'ordre proposé (on peut les prendre dans l'ordre qu'on veut). */
const INTERIOR_ANGLES = INTERIOR_SHOTS.map((shot) => ANGLE_OF_INTERIOR[shot]);
const SHOT_OF_ANGLE = Object.fromEntries(INTERIOR_SHOTS.map((shot) => [ANGLE_OF_INTERIOR[shot], shot])) as Record<string, (typeof INTERIOR_SHOTS)[number]>;

export function InteriorScreen({ inspectionId, agencyId, type, returnTo, useEngine, withPhotos = true }: Props) {
  const { t } = useLanguage();
  // Intérieur désactivé par le propriétaire : pas de photos d'intérieur, seulement kilométrage et carburant.
  const [shooting, setShooting] = useState(withPhotos);
  const { pending, blocked, syncNow } = useEvidenceSync(inspectionId);
  // Les équipements à contrôler viennent de la liste de l'agence (noms seulement, jamais de prix) : par défaut les 8 essentiels.
  const rentalQuery = useQuery({ queryKey: ['inspection-rental', inspectionId], queryFn: () => inspectionRentalId(inspectionId) });
  const equipmentList = useInspectionEquipment(agencyId, rentalQuery.data).data ?? [];
  const [km, setKm] = useState('');
  const [fuel, setFuel] = useState<string | null>(null);
  // Kilométrage et carburant lus par l'IA sur la photo du tableau de bord : ils PRÉREMPLISSENT le formulaire (l'employé vérifie et corrige).
  // Tant que la photo n'est pas analysée, on réessaie toutes les 3 secondes.
  const readingQuery = useQuery({
    queryKey: ['dashboard-reading', inspectionId],
    queryFn: async () => { const photos = await listPhotosV2(inspectionId); return { reading: latestDashboardReading(photos), clean: suggestCleanliness(photos) }; },
    refetchInterval: (query) => (query.state.data?.reading || pending === 0 ? false : 3000),
  });
  const reading = readingQuery.data?.reading ?? null;
  const suggested = readingQuery.data?.clean ?? { exterior: null, interior: null };
  const kmText = km !== '' ? km : reading?.km != null ? String(reading.km) : '';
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
  const [failed, setFailed] = useState(false);
  const [expired, setExpired] = useState(false);

  async function analyse(manual: boolean) {
    const kmValue = Number(kmText);
    if (!kmText || Number.isNaN(kmValue)) { setShowError(true); return; }
    setAnalysing(true);
    setFailed(false);
    setExpired(false);
    try {
      await syncNow();
      await saveReadings(inspectionId, { kilometrage: kmValue, fuelEighths: fuelValue === null ? null : Number(fuelValue), cleanlinessInterior: withPhotos ? cleanValue : null, cleanlinessExterior: cleanExtValue,
        // Intérieur désactivé : rien n'a été contrôlé, on n'affirme donc rien (ni équipements « présents », ni fumée).
        equipment: withPhotos ? Object.fromEntries(equipmentList.map((item) => [item.key, missing.includes(item.key) ? 'missing' : 'present'])) : null,
        smokeOdor: withPhotos && smoke !== null ? smoke === 'oui' : null });
      if (manual) await setManualMode(inspectionId);
      else {
        const outcome = await analyseInspection(inspectionId);
        if (!outcome.ok) { setFailed(true); setExpired(outcome.error === 'access_expired'); setAnalysing(false); return; }
      }
      router.replace({ pathname: '/inspection/carte', params: { inspectionId, type, ...(returnTo ? { returnTo } : {}) } });
    } catch {
      setFailed(true);
      setAnalysing(false);
    }
  }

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
      />
    );
  }

  return (
    <SafeAreaView className="flex-1 bg-background">
      <ScrollView contentContainerStyle={{ padding: 20, gap: 18 }} keyboardShouldPersistTaps="handled">
        <ThemedText type="subtitle">{t('inspectionInterior.title')}</ThemedText>
        <FormField label={t('inspectionInterior.kilometrage')} value={kmText} onChangeText={setKm} thousands unit="km" keyboardType="number-pad" error={kmText ? undefined : t('inspectionInterior.kmRequired')} showError={showError} aiRead={km === '' && reading?.km != null} />
        {reading && (km === '' || fuel === null) ? <ThemedText type="small" style={{ color: Brand.orange }}>{t('inspectionInterior.readHint', { km: reading.km != null ? reading.km.toLocaleString('fr-FR') : '—', fuel: reading.fuel != null ? `${reading.fuel}/8` : '—' })}</ThemedText> : null}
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
        {failed ? <ThemedText type="small" style={{ color: '#C0392B' }}>{expired ? t('common.accessExpired') : t('inspectionInterior.analyseFailed')}</ThemedText> : null}
        {pending > 0 ? <ThemedText type="small">{t('inspectionTour.pending', { count: pending })} · {t('inspectionTour.waitUpload')}</ThemedText> : null}
        {blocked > 0 ? <ThemedText type="small" style={{ color: '#C0392B' }}>{t('inspectionTour.blocked', { count: blocked })}</ThemedText> : null}
        <Button label={t('inspectionInterior.analyse')} loading={analysing} loadingLabel={t('inspectionInterior.analysing')} disabled={pending > 0} onPress={() => void analyse(false)} />
        {failed ? <Button variant="secondary" label={t('inspectionInterior.manualContinue')} onPress={() => void analyse(true)} /> : null}
      </ScrollView>
    </SafeAreaView>
  );
}
