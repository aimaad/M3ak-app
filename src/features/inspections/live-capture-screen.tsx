// Prise de photos de l'état de la voiture (départ / retour) : parcours guidé en 8 angles, contrôle qualité EN DIRECT, puis gros plans facultatifs.
// Écran volontairement sombre (fonction la plus importante de l'app). Aucune photo de la galerie : caméra de l'app uniquement.
import * as Location from 'expo-location';
import { router } from 'expo-router';
import { useCallback, useEffect, useReducer, useRef, useState } from 'react';
import { ActivityIndicator, Image, Pressable, useWindowDimensions, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ThemedText } from '@/components/themed-text';
import { useLanguage } from '@/i18n/use-language';

import { loadEvidenceQueue } from './evidence-queue-storage';
import { diagnoseAi } from './evidence';
import { captureAndQueue } from './evidence-sync';
import { LIVE_ANGLES, liveProgress, type LiveAngle } from './live-capture/angles';
import { computeCoverage, MAX_ZOOM_PHOTOS, missingAngles, progressAngles, ZOOM_ANGLE, type Coverage } from './live-capture/coverage';
import { CoverageDiagram } from './live-capture/coverage-diagram';
import type { UseCameraEngine } from './live-capture/engine';
import { OUTLINE_COLORS, SIMPLE_GUIDANCE, STALE_MS } from './live-capture/guidance';
import { DEFAULT_OVERLAY_LEVEL, nextOverlayLevel } from './live-capture/reference';
import { fetchDepartureReferences, type ReferenceUrls } from './live-capture/reference-api';
import { buildMetadata, JPEG_QUALITY, orientedSize, resizeAction } from './live-capture/prepare';
import { DEFAULT_THRESHOLDS, type QualityThresholds } from './live-capture/quality';
import { deriveView, initialSession, sessionReducer } from './live-capture/session';
import { boxToView } from './live-capture/detection';
import { useEvidenceSync } from './use-evidence-sync';
import { listPhotosV2, setManualMode, startInspectionV2, type InspectionV2, type InspectionV2Type } from './v2-api';

type Props = { agencyId: string; vehicleId: string; rentalId: string | null; type: InspectionV2Type; returnTo?: string; useEngine: UseCameraEngine };

const BG = '#0B0D0E';
const PANEL = 'rgba(11,13,14,0.72)';
const MUTED = 'rgba(255,255,255,0.7)';
/** Gros plans : pas de voiture à cadrer, mais netteté et luminosité contrôlées. */
const ZOOM_THRESHOLDS: QualityThresholds = { ...DEFAULT_THRESHOLDS, minEdgeDensity: 0, requireVehicle: false };

export function LiveCaptureScreen({ agencyId, vehicleId, rentalId, type, returnTo, useEngine }: Props) {
  const { t } = useLanguage();
  const { width, height } = useWindowDimensions();

  const [inspection, setInspection] = useState<InspectionV2 | null>(null);
  const [failed, setFailed] = useState(false);
  const [coverage, setCoverage] = useState<Coverage>({ covered: [], provisional: [], refused: {}, latestRecognized: null, unrecognized: 0, unrecognizedPhotoId: null, latestRefusal: null, zoomCount: 0 });
  const [retaking, setRetaking] = useState<LiveAngle | null>(null);
  // Tour libre (par défaut) : on photographie dans l'ordre qu'on veut, le serveur reconnaît le côté. Mode guidé : silhouette et ordre imposés.
  const [guidedMode, setGuidedMode] = useState(false);
  const [stage, setStage] = useState<'angles' | 'summary' | 'zoom'>('angles');
  // Calque de la photo de départ (retour seulement) : absent hors ligne ou sans photo, l'écran fonctionne alors comme d'habitude.
  const [references, setReferences] = useState<ReferenceUrls>({});
  const [brokenRefs, setBrokenRefs] = useState<string[]>([]);
  const [overlayLevel, setOverlayLevel] = useState<number>(DEFAULT_OVERLAY_LEVEL);
  const [diagnosis, setDiagnosis] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [session, dispatch] = useReducer(sessionReducer, initialSession);
  const busyRef = useRef(false);

  const inspectionId = inspection?.id;
  const cameraOn = stage !== 'summary' && Boolean(inspection);
  const thresholds = stage === 'zoom' ? ZOOM_THRESHOLDS : DEFAULT_THRESHOLDS;
  const engine = useEngine({ analyze: cameraOn });
  const hasTorch = engine.hasTorch;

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

  useEffect(() => {
    if (type !== 'retour' || !rentalId) return;
    let cancelled = false;
    void fetchDepartureReferences(rentalId).then((urls) => { if (!cancelled) setReferences(urls); });
    return () => { cancelled = true; };
  }, [type, rentalId]);

  // Horloge : fait avancer l'état même si la caméra ne renvoie plus de mesure (garantit l'apparition du bouton « Forcer »).
  useEffect(() => {
    if (!cameraOn) return;
    dispatch({ type: 'newShot', at: Date.now() });
    const timer = setInterval(() => dispatch({ type: 'tick', at: Date.now() }), 500);
    return () => clearInterval(timer);
  }, [cameraOn, stage]);

  const metrics = engine.metrics;
  const lastMetrics = useRef<typeof metrics>(null);
  useEffect(() => {
    if (!metrics || metrics === lastMetrics.current) return;
    lastMetrics.current = metrics;
    dispatch({ type: 'metrics', metrics, at: metrics.at, thresholds, hasTorch });
  }, [metrics, thresholds, hasTorch]);

  const pickAngle = useCallback((angle: LiveAngle | null) => { setRetaking(angle); dispatch({ type: 'newShot', at: Date.now() }); }, []);
  const progress = liveProgress(progressAngles(coverage));
  // Tour libre seulement si l'IA reconnaît bien le côté : sinon (IA indisponible), l'app ne peut que faire confiance au côté visé, donc on suit les consignes.
  const free = !guidedMode && retaking === null && !inspection?.manual && coverage.unrecognized === 0;
  const missing = missingAngles(coverage);
  const target: LiveAngle | null = stage === 'angles' ? (retaking ?? progress.current) : null;
  const view = deriveView(session, hasTorch, thresholds);
  // Sans analyse en direct (Expo Go) : bouton toujours libre, pas de couleur de contrôle, le serveur juge la photo.
  const referenceUri = stage === 'angles' && !free && target && !brokenRefs.includes(target) ? (references[target] ?? null) : null;
  const guidance = engine.live ? view.guidance : SIMPLE_GUIDANCE;

  /** « Pourquoi ? » : relance le contrôle de la dernière photo non reconnue et affiche la vraie cause. */
  async function explain() {
    if (!coverage.unrecognizedPhotoId) return;
    setDiagnosis('…');
    const { cause, model } = await diagnoseAi(coverage.unrecognizedPhotoId);
    setDiagnosis(t(`liveCapture.diagnosis.${cause}`, { model: model ?? '—' }));
    if (cause === 'ok') await refresh();
  }

  async function capture(forced: boolean) {
    if (!inspectionId || busyRef.current) return;
    const angle: LiveAngle | typeof ZOOM_ANGLE | null = stage === 'zoom' ? ZOOM_ANGLE : target;
    if (!angle) return;
    busyRef.current = true;
    setBusy(true);
    setMessage('');
    const measured = session.metrics ?? { sharpness: 0, brightness: 0, edgeDensity: 0 };
    try {
      const file = await engine.takePhoto();
      const size = orientedSize(file.width, file.height, file.orientation);
      const meta = buildMetadata(angle, measured, new Date(), forced, engine.live);
      const serverSeqs = (await listPhotosV2(inspectionId).catch(() => [])).filter((p) => p.angle === angle).map((p) => p.seq);
      await captureAndQueue({
        agencyId, inspectionId, angle, kind: angle === ZOOM_ANGLE ? 'closeup' : 'face', pictureUri: file.uri, serverSeqs,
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
  const autoReady = guidance.autoCapture && cameraOn && !busy && (stage === 'zoom' || target !== null);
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

  const refusalCode = free ? coverage.latestRefusal : target ? (coverage.refused[target] ?? null) : null;
  const refusedReason = refusalCode ? t(`inspectionTour.reasons.${refusalCode}`) : null;
  const text = message
    ? message
    : refusedReason && !busy
      ? t('liveCapture.refused', { reason: refusedReason })
      : t(`liveCapture.msg.${guidance.key.replace('live.', '')}`);

  if (failed) return <Centered><ThemedText style={{ color: '#fff' }}>{t('liveCapture.errorStart')}</ThemedText></Centered>;
  if (!engine.hasPermission) {
    return (
      <Centered>
        <ThemedText className="text-center" style={{ color: '#fff' }}>{t('liveCapture.permission')}</ThemedText>
        <Pressable accessibilityRole="button" onPress={() => void engine.requestPermission()} className="rounded-full bg-primary px-6 py-3"><ThemedText type="smallBold" style={{ color: '#fff' }}>{t('liveCapture.grant')}</ThemedText></Pressable>
      </Centered>
    );
  }
  if (!engine.available) return <Centered><ThemedText style={{ color: '#fff' }}>{t('liveCapture.noCamera')}</ThemedText></Centered>;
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

  const outline = OUTLINE_COLORS[guidance.color];
  const locked = !guidance.canCapture || busy;
  // Cadre qui suit la voiture détectée (build natif) : à jour seulement si la mesure est récente.
  const liveBox = stage === 'angles' && engine.detecting && session.metrics && session.now - session.metrics.at <= STALE_MS ? session.metrics.carBox : null;
  const carRect = liveBox ? boxToView(liveBox, 480, 640, width, height) : null;
  const stepLabel = stage === 'zoom' ? t('liveCapture.zoom.title') : target ? t('liveCapture.guidedInstruction', { angle: t(`liveCapture.angles.${target}`) }) : '';
  return (
    <View style={{ flex: 1, backgroundColor: BG }}>
      {engine.renderCamera({ torchOn: view.torchOn })}
      {carRect ? <View testID="car-box" pointerEvents="none" style={{ position: 'absolute', ...carRect, borderWidth: 3, borderRadius: 14, borderColor: outline }} /> : null}
      {referenceUri && overlayLevel > 0 ? (
        <Image testID="departure-overlay" source={{ uri: referenceUri }} resizeMode="cover" onError={() => setBrokenRefs((list) => [...list, target as string])} accessibilityIgnoresInvertColors pointerEvents="none" style={{ position: 'absolute', top: 0, bottom: 0, left: 0, right: 0, opacity: overlayLevel }} />
      ) : null}
      <SafeAreaView style={{ position: 'absolute', top: 0, bottom: 0, left: 0, right: 0, justifyContent: 'space-between' }} pointerEvents="box-none">
        <View style={{ gap: 10, paddingHorizontal: 16, paddingTop: 6, backgroundColor: PANEL, paddingBottom: 10 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
            <Pressable accessibilityRole="button" accessibilityLabel={t('liveCapture.close')} hitSlop={12} onPress={() => (stage === 'zoom' ? setStage('summary') : router.back())}>
              <ThemedText type="smallBold" style={{ color: '#fff' }}>✕</ThemedText>
            </Pressable>
            <ThemedText type="smallBold" style={{ color: '#fff' }}>{t('liveCapture.title')} · {t(`liveCapture.${mode}`)}</ThemedText>
            <ThemedText type="small" style={{ color: MUTED }}>{stage === 'zoom' ? t('liveCapture.zoom.count', { count: coverage.zoomCount, max: MAX_ZOOM_PHOTOS }) : t('liveCapture.step', { current: Math.min(progress.done + 1, progress.total), total: progress.total })}</ThemedText>
          </View>
          {stage === 'angles' && free ? (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
              <CoverageDiagram covered={coverage.covered} provisional={coverage.provisional} size={104} label={(angle, state) => `${t(`liveCapture.angles.${angle}`)} : ${t(`liveCapture.state.${state}`)}`} onPick={(angle) => { setGuidedMode(true); pickAngle(angle); }} />
              <View style={{ flex: 1, gap: 4 }}>
                <ThemedText type="smallBold" style={{ color: '#fff' }}>{t('liveCapture.free.hint')}</ThemedText>
                {coverage.latestRecognized ? <ThemedText type="small" style={{ color: OUTLINE_COLORS.green }}>{t('liveCapture.free.lastRecognized', { angle: t(`liveCapture.angles.${coverage.latestRecognized}`) })}</ThemedText> : null}
                {missing.length > 0 ? <ThemedText type="small" style={{ color: MUTED }}>{t('liveCapture.free.missing', { list: missing.map((a) => t(`liveCapture.angles.${a}`)).join(', ') })}</ThemedText> : null}
                {coverage.provisional.length > 0 ? <ThemedText type="small" style={{ color: OUTLINE_COLORS.orange }}>{t('liveCapture.free.analysing')}</ThemedText> : null}
              </View>
            </View>
          ) : null}
          {stage === 'angles' && !free ? (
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
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
            <ThemedText type="smallBold" style={{ color: '#fff' }}>{free ? '' : stepLabel}</ThemedText>
            {stage === 'angles' && !inspection.manual ? (
              <Pressable accessibilityRole="button" accessibilityLabel={free ? t('liveCapture.free.modeGuided') : t('liveCapture.free.modeFree')} hitSlop={8} onPress={() => { setGuidedMode(free); pickAngle(null); }} style={{ borderWidth: 1, borderColor: 'rgba(255,255,255,0.4)', borderRadius: 999, paddingHorizontal: 12, paddingVertical: 6 }}>
                <ThemedText type="smallBold" style={{ color: '#fff' }}>{free ? t('liveCapture.free.modeGuided') : t('liveCapture.free.modeFree')}</ThemedText>
              </Pressable>
            ) : null}
            {referenceUri ? (
              <Pressable accessibilityRole="button" accessibilityLabel={t('liveCapture.overlay.button')} hitSlop={8} onPress={() => setOverlayLevel(nextOverlayLevel(overlayLevel))} style={{ borderWidth: 1, borderColor: overlayLevel > 0 ? OUTLINE_COLORS.green : 'rgba(255,255,255,0.4)', borderRadius: 999, paddingHorizontal: 12, paddingVertical: 6 }}>
                <ThemedText type="smallBold" style={{ color: overlayLevel > 0 ? OUTLINE_COLORS.green : '#fff' }}>{overlayLevel > 0 ? t('liveCapture.overlay.on', { percent: Math.round(overlayLevel * 100) }) : t('liveCapture.overlay.off')}</ThemedText>
              </Pressable>
            ) : null}
          </View>
        </View>

        <View />

        <View style={{ gap: 12, paddingHorizontal: 16, paddingBottom: 18, paddingTop: 12, backgroundColor: PANEL }}>
          <View accessibilityLiveRegion="polite" style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 }}>
            <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: outline }} />
            <ThemedText type="smallBold" className="text-center" style={{ color: '#fff' }}>{text}</ThemedText>
          </View>
          {coverage.unrecognized > 0 ? (
            <View className="items-center gap-1">
              <ThemedText type="small" className="text-center" style={{ color: OUTLINE_COLORS.orange }}>{t('liveCapture.free.unrecognized')}</ThemedText>
              <Pressable accessibilityRole="button" hitSlop={8} onPress={() => void explain()}><ThemedText type="smallBold" style={{ color: '#fff', textDecorationLine: 'underline' }}>{t('liveCapture.diagnosis.why')}</ThemedText></Pressable>
              {diagnosis ? <ThemedText type="small" className="text-center" style={{ color: '#fff' }}>{diagnosis}</ThemedText> : null}
            </View>
          ) : null}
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
          {engine.live && view.showForce && !busy ? (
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
