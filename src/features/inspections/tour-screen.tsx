// Tour de la voiture : prise de vue automatique face par face (gyroscope + contrôle serveur). Aucune photo de la galerie.
import { CameraView, useCameraPermissions } from 'expo-camera';
import * as Location from 'expo-location';
import { DeviceMotion } from 'expo-sensors';
import { router } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ThemedText } from '@/components/themed-text';
import { Brand } from '@/constants/theme';
import { useLanguage } from '@/i18n/use-language';

import { FACES, ANGLE_OF_FACE, PHOTOS_PER_FACE, type Face } from '../../../supabase/functions/_shared/inspection-v2';
import { prepareEvidence, uploadEvidence, validateEvidence } from './evidence';
import {
  correctedYawOffset, emptyProgress, greenFaces, guide, isTourComplete, manualMode, nextFace, normalizeDeg, recordValidated, type TourProgress,
} from './tour-guidance';
import { listPhotosV2, nextSeq, progressFromPhotos, setManualMode, startInspectionV2, type InspectionV2, type InspectionV2Type, type PhotoV2 } from './v2-api';

type Props = { agencyId: string; vehicleId: string; rentalId: string | null; type: InspectionV2Type };

export function TourScreen({ agencyId, vehicleId, rentalId, type }: Props) {
  const { t } = useLanguage();
  const [permission, requestPermission] = useCameraPermissions();
  const cameraRef = useRef<CameraView>(null);
  const [inspection, setInspection] = useState<InspectionV2 | null>(null);
  const [photos, setPhotos] = useState<PhotoV2[]>([]);
  const [progress, setProgress] = useState<TourProgress>(emptyProgress());
  const [aiAvailable, setAiAvailable] = useState(true);
  const [message, setMessage] = useState<string>('');
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  // Valeurs des capteurs : rafraîchies par l'abonnement, lues par la minuterie (pas de rendu à chaque mesure).
  const sensors = useRef({ yaw: 0, baseYaw: null as number | null, rps: 0, stableSince: 0 });
  const yawOffset = useRef(0);
  const progressRef = useRef(progress);
  const photosRef = useRef(photos);
  const busyRef = useRef(false);
  const aiRef = useRef(true);

  useEffect(() => { progressRef.current = progress; }, [progress]);
  useEffect(() => { photosRef.current = photos; }, [photos]);
  useEffect(() => { aiRef.current = aiAvailable; }, [aiAvailable]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        // Position GPS (facultative : un refus ou un délai dépassé n'empêche jamais l'inspection).
        let position: { latitude: number; longitude: number; accuracy: number | null } | null = null;
        try {
          const granted = (await Location.requestForegroundPermissionsAsync()).granted;
          if (granted) {
            const here = await Promise.race([Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced }), new Promise<null>((resolve) => setTimeout(() => resolve(null), 4000))]);
            if (here) position = { latitude: here.coords.latitude, longitude: here.coords.longitude, accuracy: here.coords.accuracy };
          }
        } catch {
          position = null;
        }
        const created = await startInspectionV2({ agencyId, vehicleId, rentalId, type, position });
        const existing = await listPhotosV2(created.id);
        if (cancelled) return;
        setInspection(created);
        setPhotos(existing);
        setProgress(progressFromPhotos(existing));
      } catch {
        if (!cancelled) setFailed(true);
      }
    })();
    return () => { cancelled = true; };
  }, [agencyId, vehicleId, rentalId, type]);

  useEffect(() => {
    DeviceMotion.setUpdateInterval(100);
    const subscription = DeviceMotion.addListener((event) => {
      const alpha = event.rotation?.alpha;
      if (alpha === undefined) return;
      const yaw = (alpha * 180) / Math.PI;
      const s = sensors.current;
      if (s.baseYaw === null) s.baseYaw = yaw;
      s.yaw = normalizeDeg(yaw - s.baseYaw);
      const rate = event.rotationRate;
      s.rps = rate ? Math.max(Math.abs(rate.alpha ?? 0), Math.abs(rate.beta ?? 0), Math.abs(rate.gamma ?? 0)) : 0;
      if (s.rps > 12) s.stableSince = Date.now();
    });
    return () => subscription.remove();
  }, []);

  const takeAndSubmit = useCallback(async (face: Face) => {
    if (!inspection || busyRef.current || !cameraRef.current) return;
    busyRef.current = true;
    setBusy(true);
    try {
      const shot = await cameraRef.current.takePictureAsync({ quality: 0.9, skipProcessing: false });
      const prepared = await prepareEvidence(shot.uri, 'face');
      const angle = ANGLE_OF_FACE[face];
      const seq = nextSeq(photosRef.current, angle);
      const photoId = await uploadEvidence({ agencyId, inspectionId: inspection.id, angle, kind: 'face', seq, prepared });
      const verdict = await validateEvidence(photoId);
      const entry: PhotoV2 = { id: photoId, angle, kind: 'face', seq, validation: verdict.validation, detectedFace: verdict.detectedFace, rejectReason: verdict.reasons[0] ?? null };
      setPhotos((prev) => [...prev, entry]);
      if (!verdict.aiAvailable) {
        // Sans IA : gyroscope seul, c'est la personne qui décide quand une face est faite (mode manuel).
        setAiAvailable(false);
        if (!inspection.manual) void setManualMode(inspection.id);
        setProgress((p) => recordValidated(p, face));
        setMessage('');
      } else if (verdict.validation === 'valide') {
        const seen = verdict.detectedFace ?? face;
        if (seen !== face) yawOffset.current = correctedYawOffset(yawOffset.current, sensors.current.yaw, seen);
        setProgress((p) => recordValidated(p, seen));
        setMessage('');
      } else {
        setMessage(t(`inspectionTour.reasons.${verdict.reasons[0] ?? 'blurry'}`));
      }
    } catch {
      setMessage(t('inspectionTour.offlineQueued', { count: 1 }));
    } finally {
      sensors.current.stableSince = Date.now();
      busyRef.current = false;
      setBusy(false);
    }
  }, [agencyId, inspection, t]);

  // Décision toutes les 250 ms : message de guidage et prise automatique.
  useEffect(() => {
    if (!inspection) return;
    const timer = setInterval(() => {
      const target = nextFace(progressRef.current);
      if (!target) return;
      const s = sensors.current;
      const auto = manualMode(aiRef.current).autoCapture;
      const g = guide(progressRef.current, { relativeYaw: s.yaw, rotationDps: s.rps, stableMs: Date.now() - s.stableSince, lightOk: true }, { yawOffset: yawOffset.current });
      if (!auto) { setMessage(t('inspectionTour.guide.manual', { face: t(`inspectionTour.faces.${target}`) })); return; }
      if (g.key !== 'tour.capturing' || !busyRef.current) {
        const key = g.key.replace('tour.', '');
        setMessage(t(`inspectionTour.guide.${key}`, { face: g.face ? t(`inspectionTour.faces.${g.face}`) : '' }));
      }
      if (g.shouldCapture && !busyRef.current) void takeAndSubmit(g.face as Face);
    }, 250);
    return () => clearInterval(timer);
  }, [inspection, takeAndSubmit, t]);

  const done = greenFaces(progress).length;
  const complete = isTourComplete(progress);
  const target = nextFace(progress);

  if (!permission) return <ActivityIndicator style={{ flex: 1 }} />;
  if (!permission.granted) {
    return (
      <SafeAreaView className="flex-1 items-center justify-center gap-4 bg-background px-8">
        <ThemedText className="text-center">{t('inspectionTour.permission')}</ThemedText>
        <Pressable onPress={requestPermission} className="rounded-full bg-primary px-6 py-3"><ThemedText type="smallBold" style={{ color: '#fff' }}>{t('inspectionTour.grant')}</ThemedText></Pressable>
      </SafeAreaView>
    );
  }
  if (failed) return <SafeAreaView className="flex-1 items-center justify-center bg-background"><ThemedText>{t('inspectionTour.errorStart')}</ThemedText></SafeAreaView>;
  if (!inspection) return <SafeAreaView className="flex-1 items-center justify-center gap-3 bg-background"><ActivityIndicator /><ThemedText>{t('inspectionTour.starting')}</ThemedText></SafeAreaView>;

  const mode = type === 'depart' ? 'modeDepart' : type === 'retour' ? 'modeRetour' : 'modeReference';
  return (
    <View className="flex-1 bg-black">
      <CameraView ref={cameraRef} style={{ flex: 1 }} facing="back" />
      <SafeAreaView className="absolute inset-0 justify-between" pointerEvents="box-none">
        <View className="gap-2 px-5 pt-2">
          <View className="flex-row items-center justify-between">
            <ThemedText type="smallBold" style={{ color: '#fff' }}>{t('inspectionTour.title')} · {t(`inspectionTour.${mode}`)}</ThemedText>
            <ThemedText type="small" style={{ color: '#fff' }}>{t('inspectionTour.facesProgress', { done, total: FACES.length })}</ThemedText>
          </View>
          <View className="flex-row gap-1">
            {FACES.map((face) => (
              <View key={face} className="h-1.5 flex-1 rounded-full" style={{ backgroundColor: progress[face] >= PHOTOS_PER_FACE ? Brand.orange : progress[face] > 0 ? '#F5A623' : 'rgba(255,255,255,0.35)' }} />
            ))}
          </View>
        </View>
        <View className="items-center gap-3 px-6 pb-6">
          {busy ? <ActivityIndicator color="#fff" /> : null}
          <ThemedText type="smallBold" className="text-center" style={{ color: '#fff' }}>{complete ? t('inspectionTour.guide.done') : message || t('inspectionTour.walkSlowly')}</ThemedText>
          {!aiAvailable && !complete && target ? (
            <Pressable disabled={busy} onPress={() => void takeAndSubmit(target)} className="rounded-full bg-primary px-8 py-3"><ThemedText type="smallBold" style={{ color: '#fff' }}>{t('inspectionTour.manualButton')}</ThemedText></Pressable>
          ) : null}
          {complete ? (
            <Pressable onPress={() => router.replace({ pathname: '/inspection/interieur', params: { inspectionId: inspection.id, agencyId, vehicleId, type } })} className="rounded-full bg-primary px-8 py-3"><ThemedText type="smallBold" style={{ color: '#fff' }}>{t('inspectionTour.next')}</ThemedText></Pressable>
          ) : null}
          <ThemedText type="small" style={{ color: 'rgba(255,255,255,0.75)' }}>{t('inspectionTour.badges.cameraOnly')} · {t('inspectionTour.badges.serverTime')} · {t('inspectionTour.badges.gps')}</ThemedText>
        </View>
      </SafeAreaView>
    </View>
  );
}
