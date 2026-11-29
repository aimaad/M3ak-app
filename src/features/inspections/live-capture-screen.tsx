// Prise de photos de l'état de la voiture (départ / retour) : parcours guidé en 8 angles, contrôle qualité EN DIRECT, puis gros plans facultatifs.
// Écran volontairement sombre (fonction la plus importante de l'app). Aucune photo de la galerie : caméra de l'app uniquement.
import * as Location from 'expo-location';
import { router } from 'expo-router';
import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, useWindowDimensions, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Camera, CommonResolutions, useCameraDevice, useCameraPermission, usePhotoOutput } from 'react-native-vision-camera';

import { ThemedText } from '@/components/themed-text';
import { useLanguage } from '@/i18n/use-language';

import { loadEvidenceQueue } from './evidence-queue-storage';
import { captureAndQueue } from './evidence-sync';
import { LIVE_ANGLES, liveProgress, type LiveAngle } from './live-capture/angles';
import { computeCoverage, MAX_ZOOM_PHOTOS, ZOOM_ANGLE, type Coverage } from './live-capture/coverage';
import { buildMetadata, JPEG_QUALITY, orientedSize, resizeAction } from './live-capture/prepare';
import { DEFAULT_THRESHOLDS, type QualityThresholds } from './live-capture/quality';
import { deriveView, initialSession, sessionReducer } from './live-capture/session';
import { CarSilhouette, OUTLINE_COLORS } from './live-capture/silhouettes';
import { useLiveQuality } from './live-capture/use-live-quality';
import { useEvidenceSync } from './use-evidence-sync';
import { listPhotosV2, setManualMode, startInspectionV2, type InspectionV2, type InspectionV2Type } from './v2-api';

type Props = { agencyId: string; vehicleId: string; rentalId: string | null; type: InspectionV2Type; returnTo?: string };

const BG = '#0B0D0E';
const PANEL = 'rgba(11,13,14,0.72)';
const MUTED = 'rgba(255,255,255,0.7)';
/** Gros plans : pas de voiture à cadrer, mais netteté et luminosité contrôlées. */
const ZOOM_THRESHOLDS: QualityThresholds = { ...DEFAULT_THRESHOLDS, minEdgeDensity: 0 };

export function LiveCaptureScreen({ agencyId, vehicleId, rentalId, type, returnTo }: Props) {
  const { t } = useLanguage();
  const { width } = useWindowDimensions();
  const { hasPermission, requestPermission } = useCameraPermission();
  const device = useCameraDevice('back');
  const photoOutput = usePhotoOutput({ targetResolution: CommonResolutions.FHD_4_3, quality: 0.9 });

  const [inspection, setInspection] = useState<InspectionV2 | null>(null);
  const [failed, setFailed] = useState(false);
  const [coverage, setCoverage] = useState<Coverage>({ covered: [], refused: {}, zoomCount: 0 });
  const [retaking, setRetaking] = useState<LiveAngle | null>(null);
  const [stage, setStage] = useState<'angles' | 'summary' | 'zoom'>('angles');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [session, dispatch] = useReducer(sessionReducer, initialSession);
  const busyRef = useRef(false);

  const inspectionId = inspection?.id;
  const cameraOn = stage !== 'summary' && Boolean(inspection);
  const thresholds = stage === 'zoom' ? ZOOM_THRESHOLDS : DEFAULT_THRESHOLDS;
  const hasTorch = device?.hasTorch ?? false;

  const refresh = useCallback(async () => {
    if (!inspectionId) return;
    const [server, queue] = await Promise.all([listPhotosV2(inspectionId), loadEvidenceQueue()]);
    setCoverage(computeCoverage(server, queue, inspectionId));
    // Tout est reçu mais le serveur n'a pas pu juger (IA indisponible) : mode manuel, tracé sur l'inspection.
    if (!queue.some((q) => q.inspectionId === inspectionId) && server.some((p) => p.validation === 'non_verifiee')) void setManualMode(inspectionId);
  }, [inspectionId]);
  const { pending, blocked, syncNow } = useEvidenceSync(inspectionId, refresh);

  // Démarrage de l'inspection (avec la position GPS si on l'a, sans jamais bloquer).
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        let position: { latitude: number; longitude: number; accuracy: number | null } | null = null;
        try {
          if ((await Location.requestForegroundPermissionsAsync()).granted) {
            const here = await Promise.race([Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced }), new Promise<null>((resolve) => setTimeout(() => resolve(null), 4000))]);
            if (here) position = { latitude: here.coords.latitude, longitude: here.coords.longitude, accuracy: here.coords.accuracy };
          }
        } catch { position = null; }
        const created = await startInspectionV2({ agencyId, vehicleId, rentalId, type, position });
        if (!cancelled) setInspection(created);
      } catch {
        if (!cancelled) setFailed(true);
      }
    })();
    return () => { cancelled = true; };
  }, [agencyId, vehicleId, rentalId, type]);

  // Lecture asynchrone du serveur : le setState a lieu après un await.
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { void refresh(); }, [refresh]);

  // Horloge : fait avancer l'état même si la caméra ne renvoie plus de mesure (garantit l'apparition du bouton « Forcer »).
  useEffect(() => {
    if (!cameraOn) return;
    dispatch({ type: 'newShot', at: Date.now() });
    const timer = setInterval(() => dispatch({ type: 'tick', at: Date.now() }), 500);
    return () => clearInterval(timer);
  }, [cameraOn, stage]);

  const { frameOutput, metrics } = useLiveQuality(cameraOn);
  const lastMetrics = useRef(metrics);
  useEffect(() => {
    if (!metrics || metrics === lastMetrics.current) return;
    lastMetrics.current = metrics;
    dispatch({ type: 'metrics', metrics, at: metrics.at, thresholds, hasTorch });
  }, [metrics, thresholds, hasTorch]);

  const pickAngle = useCallback((angle: LiveAngle | null) => { setRetaking(angle); dispatch({ type: 'newShot', at: Date.now() }); }, []);
  const progress = liveProgress(coverage.covered);
  const target: LiveAngle | null = stage === 'angles' ? (retaking ?? progress.current) : null;
  const view = deriveView(session, hasTorch, thresholds);

  async function capture(forced: boolean) {
    if (!inspectionId || busyRef.current) return;
    const angle: LiveAngle | typeof ZOOM_ANGLE | null = stage === 'zoom' ? ZOOM_ANGLE : target;
    if (!angle) return;
    busyRef.current = true;
    setBusy(true);
    setMessage('');
    const measured = session.metrics ?? { sharpness: 0, brightness: 0, edgeDensity: 0 };
    try {
      const file = await photoOutput.capturePhotoToFile({ flashMode: 'off' }, {});
      const size = orientedSize(file.width, file.height, file.orientation);
      const meta = buildMetadata(angle, measured, new Date(), forced);
      const serverSeqs = (await listPhotosV2(inspectionId).catch(() => [])).filter((p) => p.angle === angle).map((p) => p.seq);
      await captureAndQueue({
        agencyId, inspectionId, angle, kind: angle === ZOOM_ANGLE ? 'closeup' : 'face', pictureUri: `file://${file.filePath}`, serverSeqs,
        override: { resize: resizeAction(size.width, size.height), quality: JPEG_QUALITY },
        meta: { ...meta },
      });
      setRetaking(null);
      void syncNow();
      await refresh();
      if (stage === 'zoom') setStage('summary');
    } catch {
      setMessage(t('liveCapture.captureError'));
    } finally {
      dispatch({ type: 'newShot', at: Date.now() });
      busyRef.current = false;
      setBusy(false);
    }
  }

  // Prise automatique : l'image est restée valide 1 s.
  const autoReady = view.guidance.autoCapture && cameraOn && !busy && (stage === 'zoom' || target !== null);
  useEffect(() => {
    if (!autoReady) return;
    const timer = setTimeout(() => void capture(false), 0);
    return () => clearTimeout(timer);
    // `capture` est recréée à chaque rendu : seul le passage au « vert » doit déclencher la prise.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoReady]);

  // Tous les angles pris : écran des gros plans (une seule fois par passage).
  const allDone = stage === 'angles' && progress.complete && !retaking;
  useEffect(() => {
    // Transition d'écran déclenchée par l'avancement lu sur le serveur.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (allDone) setStage('summary');
  }, [allDone]);

  const refusedReason = target && coverage.refused[target] ? t(`inspectionTour.reasons.${coverage.refused[target]}`) : null;
  const text = useMemo(() => {
    if (message) return message;
    if (refusedReason && !busy) return t('liveCapture.refused', { reason: refusedReason });
    return t(`liveCapture.msg.${view.guidance.key.replace('live.', '')}`);
  }, [message, refusedReason, busy, view.guidance.key, t]);

  if (failed) return <Centered><ThemedText style={{ color: '#fff' }}>{t('liveCapture.errorStart')}</ThemedText></Centered>;
  if (!hasPermission) {
    return (
      <Centered>
        <ThemedText className="text-center" style={{ color: '#fff' }}>{t('liveCapture.permission')}</ThemedText>
        <Pressable accessibilityRole="button" onPress={() => void requestPermission()} className="rounded-full bg-primary px-6 py-3"><ThemedText type="smallBold" style={{ color: '#fff' }}>{t('liveCapture.grant')}</ThemedText></Pressable>
      </Centered>
    );
  }
  if (!device) return <Centered><ThemedText style={{ color: '#fff' }}>{t('liveCapture.noCamera')}</ThemedText></Centered>;
  if (!inspection) return <Centered><ActivityIndicator color="#fff" /><ThemedText style={{ color: '#fff' }}>{t('liveCapture.starting')}</ThemedText></Centered>;

  const next = () => router.replace({ pathname: '/inspection/roues', params: { inspectionId: inspection.id, agencyId, vehicleId, type, ...(returnTo ? { returnTo } : {}) } });
  const mode = type === 'depart' ? 'modeDepart' : type === 'retour' ? 'modeRetour' : 'modeReference';

  if (stage === 'summary') {
    const left = MAX_ZOOM_PHOTOS - coverage.zoomCount;
    return (
      <SafeAreaView style={{ flex: 1, backgroundColor: BG, padding: 24, justifyContent: 'space-between' }}>
        <View style={{ gap: 12 }}>
          <ThemedText type="subtitle" style={{ color: '#fff' }}>{t('liveCapture.allDone', { total: LIVE_ANGLES.length })}</ThemedText>
          <ThemedText type="smallBold" style={{ color: OUTLINE_COLORS.green }}>{t('liveCapture.zoom.title')}</ThemedText>
          <ThemedText style={{ color: MUTED }}>{t('liveCapture.zoom.intro')}</ThemedText>
          <ThemedText type="smallBold" style={{ color: '#fff' }}>{t('liveCapture.zoom.count', { count: coverage.zoomCount, max: MAX_ZOOM_PHOTOS })}</ThemedText>
          {pending > 0 ? <ThemedText type="small" style={{ color: MUTED }}>{t('liveCapture.pending', { count: pending })}</ThemedText> : null}
          {blocked > 0 ? <ThemedText type="small" style={{ color: OUTLINE_COLORS.orange }}>{t('liveCapture.blocked', { count: blocked })}</ThemedText> : null}
        </View>
        <View style={{ gap: 12 }}>
          <Pressable accessibilityRole="button" disabled={left <= 0} onPress={() => setStage('zoom')} style={{ opacity: left <= 0 ? 0.4 : 1, borderWidth: 1, borderColor: 'rgba(255,255,255,0.4)', borderRadius: 999, paddingVertical: 14, alignItems: 'center' }}>
            <ThemedText type="smallBold" style={{ color: '#fff' }}>{left <= 0 ? t('liveCapture.zoom.max') : t('liveCapture.zoom.add')}</ThemedText>
          </Pressable>
          <Pressable accessibilityRole="button" onPress={next} className="rounded-full bg-primary" style={{ paddingVertical: 14, alignItems: 'center' }}>
            <ThemedText type="smallBold" style={{ color: '#fff' }}>{coverage.zoomCount > 0 ? t('liveCapture.zoom.finish') : t('liveCapture.zoom.skip')}</ThemedText>
          </Pressable>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 8 }}>
            {LIVE_ANGLES.map((a) => (
              <Pressable key={a} accessibilityRole="button" accessibilityLabel={t('liveCapture.retakeAngle', { angle: t(`liveCapture.angles.${a}`) })} hitSlop={6} onPress={() => { pickAngle(a); setStage('angles'); }} style={{ borderWidth: 1, borderColor: 'rgba(255,255,255,0.25)', borderRadius: 999, paddingHorizontal: 10, paddingVertical: 6 }}>
                <ThemedText type="small" style={{ color: MUTED }}>{t('liveCapture.retake')} · {t(`liveCapture.angles.${a}`)}</ThemedText>
              </Pressable>
            ))}
          </View>
        </View>
      </SafeAreaView>
    );
  }

  const outline = OUTLINE_COLORS[view.guidance.color];
  const locked = !view.guidance.canCapture || busy;
  const stepLabel = stage === 'zoom' ? t('liveCapture.zoom.title') : target ? t(`liveCapture.angles.${target}`) : '';
  return (
    <View style={{ flex: 1, backgroundColor: BG }}>
      <Camera style={{ flex: 1 }} device={device} isActive outputs={[photoOutput, frameOutput]} torchMode={view.torchOn ? 'on' : 'off'} resizeMode="cover" />
      <SafeAreaView style={{ position: 'absolute', top: 0, bottom: 0, left: 0, right: 0, justifyContent: 'space-between' }} pointerEvents="box-none">
        <View style={{ gap: 10, paddingHorizontal: 16, paddingTop: 6, backgroundColor: PANEL, paddingBottom: 10 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
            <Pressable accessibilityRole="button" accessibilityLabel={t('liveCapture.close')} hitSlop={12} onPress={() => (stage === 'zoom' ? setStage('summary') : router.back())}>
              <ThemedText type="smallBold" style={{ color: '#fff' }}>✕</ThemedText>
            </Pressable>
            <ThemedText type="smallBold" style={{ color: '#fff' }}>{t('liveCapture.title')} · {t(`liveCapture.${mode}`)}</ThemedText>
            <ThemedText type="small" style={{ color: MUTED }}>{stage === 'zoom' ? t('liveCapture.zoom.count', { count: coverage.zoomCount, max: MAX_ZOOM_PHOTOS }) : t('liveCapture.step', { current: Math.min(progress.done + 1, progress.total), total: progress.total })}</ThemedText>
          </View>
          {stage === 'angles' ? (
            <View style={{ flexDirection: 'row', gap: 4 }}>
              {LIVE_ANGLES.map((a) => {
                const done = coverage.covered.includes(a);
                const isCurrent = a === target;
                return (
                  <Pressable key={a} accessibilityRole="button" accessibilityLabel={t('liveCapture.retakeAngle', { angle: t(`liveCapture.angles.${a}`) })} hitSlop={8} disabled={!done && !isCurrent} onPress={() => pickAngle(a)} style={{ flex: 1, paddingVertical: 6 }}>
                    <View style={{ height: 6, borderRadius: 3, backgroundColor: isCurrent ? '#fff' : done ? OUTLINE_COLORS.green : 'rgba(255,255,255,0.25)' }} />
                  </Pressable>
                );
              })}
            </View>
          ) : null}
          <ThemedText type="smallBold" style={{ color: '#fff' }}>{stepLabel}</ThemedText>
        </View>

        {stage === 'angles' && target ? (
          <View style={{ alignItems: 'center' }} pointerEvents="none">
            <CarSilhouette angle={target} color={view.guidance.color} width={Math.min(width - 24, 460)} />
          </View>
        ) : <View />}

        <View style={{ gap: 12, paddingHorizontal: 16, paddingBottom: 18, paddingTop: 12, backgroundColor: PANEL }}>
          <View accessibilityLiveRegion="polite" style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 }}>
            <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: outline }} />
            <ThemedText type="smallBold" className="text-center" style={{ color: '#fff' }}>{text}</ThemedText>
          </View>
          {view.torchJustAuto ? <ThemedText type="small" className="text-center" style={{ color: OUTLINE_COLORS.orange }}>{t('liveCapture.torchAuto')}</ThemedText> : null}
          {pending > 0 ? <ThemedText type="small" className="text-center" style={{ color: MUTED }}>{t('liveCapture.pending', { count: pending })}</ThemedText> : null}
          {blocked > 0 ? <ThemedText type="small" className="text-center" style={{ color: OUTLINE_COLORS.orange }}>{t('liveCapture.blocked', { count: blocked })}</ThemedText> : null}
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
            <View style={{ width: 96, alignItems: 'flex-start' }}>
              {hasTorch ? (
                <Pressable accessibilityRole="button" accessibilityState={{ selected: view.torchOn }} onPress={() => dispatch({ type: 'tapTorch', hasTorch })} style={{ borderWidth: 1, borderColor: view.torchOn ? '#FFD666' : 'rgba(255,255,255,0.4)', borderRadius: 999, paddingHorizontal: 14, paddingVertical: 10 }}>
                  <ThemedText type="smallBold" style={{ color: view.torchOn ? '#FFD666' : '#fff' }}>{view.torchOn ? t('liveCapture.torchOn') : t('liveCapture.torchOff')}</ThemedText>
                </Pressable>
              ) : null}
            </View>
            <Pressable accessibilityRole="button" accessibilityLabel={t('liveCapture.capture')} accessibilityState={{ disabled: locked }} disabled={locked} onPress={() => void capture(false)} style={{ width: 76, height: 76, borderRadius: 38, borderWidth: 4, borderColor: outline, alignItems: 'center', justifyContent: 'center', opacity: locked ? 0.45 : 1 }}>
              {busy ? <ActivityIndicator color="#fff" /> : <View style={{ width: 56, height: 56, borderRadius: 28, backgroundColor: outline }} />}
            </Pressable>
            <View style={{ width: 96, alignItems: 'flex-end' }}>
              {retaking || stage === 'zoom' ? (
                <Pressable accessibilityRole="button" onPress={() => { pickAngle(null); if (stage === 'zoom') setStage('summary'); }} hitSlop={8}><ThemedText type="small" style={{ color: MUTED }}>{t('liveCapture.close')}</ThemedText></Pressable>
              ) : null}
            </View>
          </View>
          {view.showForce && !busy ? (
            <View style={{ alignItems: 'center', gap: 4 }}>
              <ThemedText type="small" className="text-center" style={{ color: MUTED }}>{t('liveCapture.forceHint')}</ThemedText>
              <Pressable accessibilityRole="button" onPress={() => void capture(true)} hitSlop={8} style={{ paddingVertical: 8, paddingHorizontal: 14 }}>
                <ThemedText type="smallBold" style={{ color: OUTLINE_COLORS.orange, textDecorationLine: 'underline' }}>{t('liveCapture.force')}</ThemedText>
              </Pressable>
            </View>
          ) : null}
        </View>
      </SafeAreaView>
    </View>
  );
}

function Centered({ children }: { children: React.ReactNode }) {
  return <SafeAreaView style={{ flex: 1, backgroundColor: BG, alignItems: 'center', justifyContent: 'center', gap: 16, padding: 32 }}>{children}</SafeAreaView>;
}
