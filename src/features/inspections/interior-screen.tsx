// Intérieur et équipements : 4 photos guidées (tableau de bord, sièges avant/arrière, coffre) + relevés, puis analyse.
import { CameraView, useCameraPermissions } from 'expo-camera';
import { router } from 'expo-router';
import { useRef, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Button, FormField, Segmented } from '@/components/form';
import { ThemedText } from '@/components/themed-text';
import { useLanguage } from '@/i18n/use-language';

import { ANGLE_OF_INTERIOR, INTERIOR_SHOTS } from '../../../supabase/functions/_shared/inspection-v2';
import { prepareEvidence, uploadEvidence, validateEvidence } from './evidence';
import { analyseInspection, listPhotosV2, nextSeq, saveReadings, setManualMode } from './v2-api';

type Props = { inspectionId: string; agencyId: string; type: string };

export function InteriorScreen({ inspectionId, agencyId, type }: Props) {
  const { t } = useLanguage();
  const [permission, requestPermission] = useCameraPermissions();
  const cameraRef = useRef<CameraView>(null);
  const [index, setIndex] = useState(0);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');
  const [km, setKm] = useState('');
  const [fuel, setFuel] = useState<string | null>(null);
  const [clean, setClean] = useState<'propre' | 'sale' | 'tres_sale' | null>(null);
  const [smoke, setSmoke] = useState<'oui' | 'non' | null>(null);
  const [showError, setShowError] = useState(false);
  const [analysing, setAnalysing] = useState(false);
  const [failed, setFailed] = useState(false);

  const shot = INTERIOR_SHOTS[index];
  const shooting = index < INTERIOR_SHOTS.length;

  async function takeShot() {
    if (!cameraRef.current || busy) return;
    setBusy(true);
    setProblem('');
    try {
      const picture = await cameraRef.current.takePictureAsync({ quality: 0.9 });
      const prepared = await prepareEvidence(picture.uri, 'interior');
      const angle = ANGLE_OF_INTERIOR[shot];
      const seq = nextSeq(await listPhotosV2(inspectionId), angle);
      const photoId = await uploadEvidence({ agencyId, inspectionId, angle, kind: 'interior', seq, prepared });
      const verdict = await validateEvidence(photoId);
      if (!verdict.aiAvailable) void setManualMode(inspectionId);
      if (verdict.validation === 'refusee') setProblem(t('inspectionInterior.retake', { reason: t(`inspectionTour.reasons.${verdict.reasons[0] ?? 'blurry'}`) }));
      else setIndex((i) => i + 1);
    } catch {
      setProblem(t('inspectionTour.offlineQueued', { count: 1 }));
    } finally {
      setBusy(false);
    }
  }

  async function analyse(manual: boolean) {
    const kmValue = Number(km);
    if (!km || Number.isNaN(kmValue)) { setShowError(true); return; }
    setAnalysing(true);
    setFailed(false);
    try {
      await saveReadings(inspectionId, { kilometrage: kmValue, fuelEighths: fuel === null ? null : Number(fuel), cleanlinessInterior: clean, smokeOdor: smoke === null ? null : smoke === 'oui' });
      if (manual) await setManualMode(inspectionId);
      else {
        const outcome = await analyseInspection(inspectionId);
        if (!outcome.ok) { setFailed(true); setAnalysing(false); return; }
      }
      router.replace({ pathname: '/inspection/carte', params: { inspectionId, type } });
    } catch {
      setFailed(true);
      setAnalysing(false);
    }
  }

  if (!permission) return <ActivityIndicator style={{ flex: 1 }} />;
  if (shooting && !permission.granted) {
    return (
      <SafeAreaView className="flex-1 items-center justify-center gap-4 bg-background px-8">
        <ThemedText className="text-center">{t('inspectionTour.permission')}</ThemedText>
        <Button label={t('inspectionTour.grant')} onPress={requestPermission} />
      </SafeAreaView>
    );
  }

  if (shooting) {
    return (
      <View className="flex-1 bg-black">
        <CameraView ref={cameraRef} style={{ flex: 1 }} facing="back" />
        <SafeAreaView className="absolute inset-0 justify-between" pointerEvents="box-none">
          <View className="gap-1 px-5 pt-2">
            <ThemedText type="smallBold" style={{ color: '#fff' }}>{t('inspectionInterior.title')}</ThemedText>
            <ThemedText type="small" style={{ color: '#fff' }}>{t('inspectionInterior.remaining', { count: INTERIOR_SHOTS.length - index })}</ThemedText>
          </View>
          <View className="items-center gap-3 px-6 pb-6">
            <ThemedText type="smallBold" className="text-center" style={{ color: '#fff' }}>{t('inspectionInterior.shotsIntro', { shot: t(`inspectionInterior.shots.${shot}`) })}</ThemedText>
            {problem ? <ThemedText type="small" className="text-center" style={{ color: '#F5A623' }}>{problem}</ThemedText> : null}
            <Pressable disabled={busy} onPress={() => void takeShot()} accessibilityLabel={t('inspectionInterior.shoot')} className="h-16 w-16 items-center justify-center rounded-full border-4 border-white bg-white/30">
              {busy ? <ActivityIndicator color="#fff" /> : null}
            </Pressable>
          </View>
        </SafeAreaView>
      </View>
    );
  }

  return (
    <SafeAreaView className="flex-1 bg-background">
      <ScrollView contentContainerStyle={{ padding: 20, gap: 18 }} keyboardShouldPersistTaps="handled">
        <ThemedText type="subtitle">{t('inspectionInterior.title')}</ThemedText>
        <FormField label={t('inspectionInterior.kilometrage')} value={km} onChangeText={setKm} thousands unit="km" keyboardType="number-pad" error={t('inspectionInterior.kmRequired')} showError={showError && !km} />
        <Segmented
          label={t('inspectionInterior.fuel')}
          options={['0', '1', '2', '3', '4', '5', '6', '7', '8'].map((v) => ({ value: v, label: v }))}
          value={fuel}
          onChange={setFuel}
        />
        <Segmented
          label={t('inspectionInterior.cleanliness')}
          options={[{ value: 'propre', label: t('inspectionInterior.clean') }, { value: 'sale', label: t('inspectionInterior.dirty') }, { value: 'tres_sale', label: t('inspectionInterior.veryDirty') }]}
          value={clean}
          onChange={setClean}
        />
        <Segmented
          label={t('inspectionInterior.smoke')}
          options={[{ value: 'non', label: t('inspectionInterior.no') }, { value: 'oui', label: t('inspectionInterior.yes') }]}
          value={smoke}
          onChange={setSmoke}
        />
        <ThemedText type="small">{t('inspectionInterior.smokeNote')}</ThemedText>
        {failed ? <ThemedText type="small" style={{ color: '#C0392B' }}>{t('inspectionInterior.analyseFailed')}</ThemedText> : null}
        <Button label={t('inspectionInterior.analyse')} loading={analysing} loadingLabel={t('inspectionInterior.analysing')} onPress={() => void analyse(false)} />
        {failed ? <Button variant="secondary" label={t('inspectionInterior.manualContinue')} onPress={() => void analyse(true)} /> : null}
      </ScrollView>
    </SafeAreaView>
  );
}
