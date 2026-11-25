// Tour de la voiture : prise de vue automatique face par face (gyroscope + contrôle serveur). Aucune photo de la galerie.
// Les photos passent par la file d'envoi persistante : une face ne devient VERTE qu'après réception et validation par le serveur.
import { CameraView, useCameraPermissions } from 'expo-camera';
import * as Location from 'expo-location';
import { router } from 'expo-router';
import { DeviceMotion } from 'expo-sensors';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ThemedText } from '@/components/themed-text';
import { Brand } from '@/constants/theme';
import { useLanguage } from '@/i18n/use-language';

import { ANGLE_OF_FACE, FACES, PHOTOS_PER_FACE, type Face } from '../../../supabase/functions/_shared/inspection-v2';
import { guidanceProgress, pendingFaceCounts } from './evidence-queue';
import { loadEvidenceQueue } from './evidence-queue-storage';
import { captureAndQueue } from './evidence-sync';
import { asFace, progressFromPhotos, type PhotoV2 } from './photo-progress';
import { correctedYawOffset, emptyProgress, greenFaces, guide, isTourComplete, manualMode, nextFace, normalizeDeg, type TourProgress } from './tour-guidance';
import { useEvidenceSync } from './use-evidence-sync';
import { listPhotosV2, setManualMode, startInspectionV2, type InspectionV2, type InspectionV2Type } from './v2-api';

type Props = { agencyId: string; vehicleId: string; rentalId: string | null; type: InspectionV2Type; returnTo?: string };

export function TourScreen({ agencyId, vehicleId, rentalId, type, returnTo }: Props) {
  const { t } = useLanguage();
  const [permission, requestPermission] = useCameraPermissions();
  const cameraRef = useRef<CameraView>(null);
  const [inspection, setInspection] = useState<InspectionV2 | null>(null);
  const [photos, setPhotos] = useState<PhotoV2[]>([]);
  const [pendingFaces, setPendingFaces] = useState<TourProgress>(emptyProgress());
  const [manual, setManual] = useState(false);
  const [sensorsOk, setSensorsOk] = useState(true);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  // Capteurs : rafraîchis par l'abonnement, lus par la minuterie (pas de rendu à chaque mesure).
  const sensors = useRef({ yaw: 0, baseYaw: null as number | null, rps: 0, stableSince: 0 });
  const yawOffset = useRef(0);
  const busyRef = useRef(false);
  const handled = useRef(new Set<string>());

  // Avancement AFFICHÉ : uniquement ce que le serveur a reçu et validé. Avancement du GUIDAGE : + photos en attente (on peut continuer hors ligne).
  const serverProgress = useMemo(() => progressFromPhotos(photos, manual), [photos, manual]);
  const guided = useMemo(() => guidanceProgress(serverProgress, pendingFaces), [serverProgress, pendingFaces]);
  const progressRef = useRef(guided);
  const manualRef = useRef(manual);
  useEffect(() => { progressRef.current = guided; manualRef.current = manual; }, [guided, manual]);

  const inspectionId = inspection?.id;
  const refresh = useCallback(async () => {
    if (!inspectionId) return;
    const [server, queue] = await Promise.all([listPhotosV2(inspectionId), loadEvidenceQueue()]);
    setPhotos(server);
    setPendingFaces(pendingFaceCounts(queue, inspectionId));
    const waiting = queue.some((q) => q.inspectionId === inspectionId);
    // Tout est reçu mais le serveur n'a pas pu juger (IA indisponible) : mode manuel, tracé sur l'inspection.
    if (!waiting && server.some((p) => p.kind === 'face' && p.validation === 'non_verifiee')) {
      setManual(true);
      void setManualMode(inspectionId);
    }
    for (const p of server) {
      if (handled.current.has(p.id)) continue;
      if (p.validation === 'refusee') {
        handled.current.add(p.id);
        setMessage(t(`inspectionTour.reasons.${p.rejectReason ?? 'blurry'}`));
      } else if (p.validation === 'valide') {
        handled.current.add(p.id);
        // La face reconnue par le serveur prime sur le gyroscope : on recale le cap si elles diffèrent.
        const seen = asFace(p.detectedFace);
        if (seen && p.kind === 'face') yawOffset.current = correctedYawOffset(yawOffset.current, sensors.current.yaw, seen);
      }
    }
  }, [inspectionId, t]);

  const { pending, blocked, syncNow } = useEvidenceSync(inspectionId, refresh);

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
        if (cancelled) return;
        setInspection(created);
        setManual(created.manual);
      } catch {
        if (!cancelled) setFailed(true);
      }
    })();
    return () => { cancelled = true; };
  }, [agencyId, vehicleId, rentalId, type]);

  // Lecture asynchrone du serveur : le setState a lieu après un await.
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { void refresh(); }, [refresh]);

  useEffect(() => {
    let subscription: { remove: () => void } | null = null;
    let active = true;
    (async () => {
      // Sans capteur de mouvement : mode manuel (la personne appuie pour photographier), jamais de blocage.
      if (!(await DeviceMotion.isAvailableAsync().catch(() => false))) { if (active) setSensorsOk(false); return; }
      DeviceMotion.setUpdateInterval(100);
      subscription = DeviceMotion.addListener((event) => {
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
    })();
    return () => { active = false; subscription?.remove(); };
  }, []);

  const capture = useCallback(async (face: Face) => {
    if (!inspectionId || busyRef.current || !cameraRef.current) return;
    busyRef.current = true;
    setBusy(true);
    try {
      const shot = await cameraRef.current.takePictureAsync({ quality: 0.9 });
      const angle = ANGLE_OF_FACE[face];
      const serverSeqs = (await listPhotosV2(inspectionId).catch(() => [] as PhotoV2[])).filter((p) => p.angle === angle).map((p) => p.seq);
      await captureAndQueue({ agencyId, inspectionId, angle, kind: 'face', pictureUri: shot.uri, serverSeqs });
      setMessage('');
      void syncNow();                       // l'envoi se fait en arrière-plan : on peut continuer à marcher
      setPendingFaces(pendingFaceCounts(await loadEvidenceQueue(), inspectionId));
    } catch {
      setMessage(t('inspectionTour.captureError'));
    } finally {
      sensors.current.stableSince = Date.now();
      busyRef.current = false;
      setBusy(false);
    }
  }, [agencyId, inspectionId, syncNow, t]);

  // Décision toutes les 250 ms : message de guidage et prise automatique.
  const automatic = sensorsOk && manualMode(!manual).autoCapture;
  useEffect(() => {
    if (!inspectionId) return;
    const timer = setInterval(() => {
      const target = nextFace(progressRef.current);
      if (!target || !automatic) return;
      const s = sensors.current;
      const g = guide(progressRef.current, { relativeYaw: s.yaw, rotationDps: s.rps, stableMs: Date.now() - s.stableSince, lightOk: true }, { yawOffset: yawOffset.current });
      if (!busyRef.current) setMessage(t(`inspectionTour.guide.${g.key.replace('tour.', '')}`, { face: g.face ? t(`inspectionTour.faces.${g.face}`) : '' }));
      if (g.shouldCapture && !busyRef.current) void capture(g.face as Face);
    }, 250);
    return () => clearInterval(timer);
  }, [inspectionId, automatic, capture, t]);

  const done = greenFaces(serverProgress).length;
  const complete = isTourComplete(serverProgress);
  const target = nextFace(guided);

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
  const manualHint = !automatic && target ? t('inspectionTour.guide.manual', { face: t(`inspectionTour.faces.${target}`) }) : '';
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
              <View key={face} className="h-1.5 flex-1 rounded-full" style={{ backgroundColor: serverProgress[face] >= PHOTOS_PER_FACE ? Brand.orange : serverProgress[face] + pendingFaces[face] > 0 ? '#F5A623' : 'rgba(255,255,255,0.35)' }} />
            ))}
          </View>
          {pending > 0 ? <ThemedText type="small" style={{ color: 'rgba(255,255,255,0.8)' }}>{t('inspectionTour.pending', { count: pending })}</ThemedText> : null}
          {blocked > 0 ? <ThemedText type="small" style={{ color: '#F5A623' }}>{t('inspectionTour.blocked', { count: blocked })}</ThemedText> : null}
        </View>
        <View className="items-center gap-3 px-6 pb-6">
          {busy ? <ActivityIndicator color="#fff" /> : null}
          <ThemedText type="smallBold" className="text-center" style={{ color: '#fff' }}>{complete ? t('inspectionTour.guide.done') : manualHint || message || t('inspectionTour.walkSlowly')}</ThemedText>
          {!sensorsOk ? <ThemedText type="small" style={{ color: 'rgba(255,255,255,0.8)' }}>{t('inspectionTour.sensorsOff')}</ThemedText> : null}
          {manual ? <ThemedText type="small" style={{ color: 'rgba(255,255,255,0.8)' }}>{t('inspectionTour.manualNotice')}</ThemedText> : null}
          {!automatic && !complete && target ? (
            <Pressable disabled={busy} onPress={() => void capture(target)} className="rounded-full bg-primary px-8 py-3"><ThemedText type="smallBold" style={{ color: '#fff' }}>{t('inspectionTour.manualButton')}</ThemedText></Pressable>
          ) : null}
          {complete ? (
            <Pressable onPress={() => router.replace({ pathname: '/inspection/roues', params: { inspectionId: inspection.id, agencyId, vehicleId, type, ...(returnTo ? { returnTo } : {}) } })} className="rounded-full bg-primary px-8 py-3"><ThemedText type="smallBold" style={{ color: '#fff' }}>{t('inspectionTour.next')}</ThemedText></Pressable>
          ) : null}
          <ThemedText type="small" style={{ color: 'rgba(255,255,255,0.75)' }}>{t('inspectionTour.badges.cameraOnly')} · {t('inspectionTour.badges.serverTime')} · {t('inspectionTour.badges.gps')}</ThemedText>
        </View>
      </SafeAreaView>
    </View>
  );
}
