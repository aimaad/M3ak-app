// Les 4 roues (jante + pneu), même moteur que le tour de la voiture : écran sombre, contrôle de qualité en direct (build natif), flash,
// « Forcer la capture », refus expliqués par le serveur. On choisit la roue sur le schéma (ordre libre) ou on suit l'ordre proposé.
import { router } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ThemedText } from '@/components/themed-text';
import { useLanguage } from '@/i18n/use-language';

import { loadEvidenceQueue } from './evidence-queue-storage';
import { captureAndQueue } from './evidence-sync';
import { CoverageDiagram } from './live-capture/coverage-diagram';
import { OUTLINE_COLORS } from './live-capture/guidance';
import type { UseCameraEngine } from './live-capture/engine';
import { buildMetadata, JPEG_QUALITY, orientedSize, resizeAction } from './live-capture/prepare';
import { DEFAULT_THRESHOLDS, type QualityThresholds } from './live-capture/quality';
import { useCaptureSession } from './live-capture/use-capture-session';
import { computeWheelCoverage, missingWheels, nextWheel, WHEEL_ANGLES, WHEEL_POSITIONS, type WheelAngle, type WheelCoverage } from './live-capture/wheels';
import { useEvidenceSync } from './use-evidence-sync';
import { listPhotosV2 } from './v2-api';

type Props = { inspectionId: string; agencyId: string; type: string; returnTo?: string; useEngine: UseCameraEngine };

const BG = '#0B0D0E';
const PANEL = 'rgba(11,13,14,0.72)';
const MUTED = 'rgba(255,255,255,0.7)';
/** Une roue n'a pas de voiture entière à cadrer : netteté et luminosité seulement. */
const WHEEL_THRESHOLDS: QualityThresholds = { ...DEFAULT_THRESHOLDS, minEdgeDensity: 0, requireVehicle: false };

export function WheelsScreen({ inspectionId, agencyId, type, returnTo, useEngine }: Props) {
  const { t } = useLanguage();
  const [coverage, setCoverage] = useState<WheelCoverage>({ covered: [], provisional: [], refused: {} });
  const [selected, setSelected] = useState<WheelAngle | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const busyRef = useRef(false);

  const target = nextWheel(coverage, selected);
  const allDone = target === null;
  const engine = useEngine({ analyze: !allDone });
  const { session, dispatch, view, guidance } = useCaptureSession({ engine, active: !allDone, resetKey: target ?? 'done', thresholds: WHEEL_THRESHOLDS });

  const refresh = useCallback(async () => {
    const [server, queue] = await Promise.all([listPhotosV2(inspectionId), loadEvidenceQueue()]);
    setCoverage(computeWheelCoverage(server, queue, inspectionId));
  }, [inspectionId]);
  const { pending, blocked, syncNow } = useEvidenceSync(inspectionId, refresh);
  // Lecture asynchrone du serveur : le setState a lieu après un await.
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { void refresh(); }, [refresh]);

  async function capture(forced: boolean) {
    if (!target || busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    setMessage('');
    const measured = session.metrics ?? { sharpness: 0, brightness: 0, edgeDensity: 0 };
    try {
      const file = await engine.takePhoto();
      const size = orientedSize(file.width, file.height, file.orientation);
      const serverSeqs = (await listPhotosV2(inspectionId).catch(() => [])).filter((p) => p.angle === target).map((p) => p.seq);
      await captureAndQueue({
        agencyId, inspectionId, angle: target, kind: 'face', pictureUri: file.uri, serverSeqs,
        override: { resize: resizeAction(size.width, size.height), quality: JPEG_QUALITY },
        meta: { ...buildMetadata(target, measured, new Date(), forced, engine.live) },
      });
      setSelected(null);
      void syncNow();
      await refresh();
    } catch {
      setMessage(t('liveCapture.captureError'));
    } finally {
      dispatch({ type: 'newShot', at: Date.now() });
      busyRef.current = false;
      setBusy(false);
    }
  }

  // Prise automatique : l'image est restée valide 1 s.
  const autoReady = guidance.autoCapture && !allDone && !busy;
  useEffect(() => {
    if (!autoReady) return;
    const timer = setTimeout(() => void capture(false), 0);
    return () => clearTimeout(timer);
    // `capture` est recréée à chaque rendu : seul le passage au « vert » doit déclencher la prise.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoReady]);

  const refusalCode = target ? (coverage.refused[target] ?? null) : null;
  const text = message ? message : refusalCode && !busy ? t('liveCapture.refused', { reason: t(`inspectionTour.reasons.${refusalCode}`) }) : t(`liveCapture.msg.${guidance.key.replace('live.', '')}`);
  const diagramLabel = (wheel: WheelAngle, state: 'covered' | 'provisional' | 'missing') => `${t(`inspectionWheels.wheels.${wheel}`)} : ${t(`inspectionWheels.state.${state}`)}`;
  const next = () => router.replace({ pathname: '/inspection/interieur', params: { inspectionId, agencyId, type, ...(returnTo ? { returnTo } : {}) } });

  if (!engine.hasPermission) {
    return (
      <SafeAreaView style={{ flex: 1, backgroundColor: BG, alignItems: 'center', justifyContent: 'center', gap: 16, padding: 32 }}>
        <ThemedText className="text-center" style={{ color: '#fff' }}>{t('liveCapture.permission')}</ThemedText>
        <Pressable accessibilityRole="button" onPress={() => void engine.requestPermission()} className="rounded-full bg-primary px-6 py-3"><ThemedText type="smallBold" style={{ color: '#fff' }}>{t('liveCapture.grant')}</ThemedText></Pressable>
      </SafeAreaView>
    );
  }
  if (!engine.available) return <SafeAreaView style={{ flex: 1, backgroundColor: BG, alignItems: 'center', justifyContent: 'center' }}><ThemedText style={{ color: '#fff' }}>{t('liveCapture.noCamera')}</ThemedText></SafeAreaView>;

  if (allDone) {
    return (
      <SafeAreaView style={{ flex: 1, backgroundColor: BG, padding: 24, justifyContent: 'space-between' }}>
        <View style={{ gap: 14, alignItems: 'center' }}>
          <ThemedText type="subtitle" style={{ color: '#fff' }}>{t('inspectionWheels.allDone')}</ThemedText>
          <CoverageDiagram positions={WHEEL_POSITIONS} covered={coverage.covered} provisional={coverage.provisional} size={180} label={diagramLabel} onPick={(wheel) => setSelected(wheel)} />
          <ThemedText type="small" style={{ color: MUTED }}>{t('inspectionWheels.allDoneHint')}</ThemedText>
          {pending > 0 ? <ThemedText type="small" style={{ color: MUTED }}>{t('liveCapture.pending', { count: pending })}</ThemedText> : null}
          {blocked > 0 ? <ThemedText type="small" style={{ color: OUTLINE_COLORS.orange }}>{t('liveCapture.blocked', { count: blocked })}</ThemedText> : null}
        </View>
        <Pressable accessibilityRole="button" onPress={next} className="rounded-full bg-primary" style={{ paddingVertical: 14, alignItems: 'center' }}>
          <ThemedText type="smallBold" style={{ color: '#fff' }}>{t('inspectionWheels.next')}</ThemedText>
        </Pressable>
      </SafeAreaView>
    );
  }

  const outline = OUTLINE_COLORS[guidance.color];
  const locked = !guidance.canCapture || busy;
  const missing = missingWheels(coverage);
  return (
    <View style={{ flex: 1, backgroundColor: BG }}>
      {engine.renderCamera({ torchOn: view.torchOn })}
      <SafeAreaView style={{ position: 'absolute', top: 0, bottom: 0, left: 0, right: 0, justifyContent: 'space-between' }} pointerEvents="box-none">
        <View style={{ gap: 8, paddingHorizontal: 16, paddingTop: 6, paddingBottom: 10, backgroundColor: PANEL }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
            <Pressable accessibilityRole="button" accessibilityLabel={t('liveCapture.close')} hitSlop={12} onPress={() => router.back()}><ThemedText type="smallBold" style={{ color: '#fff' }}>✕</ThemedText></Pressable>
            <ThemedText type="smallBold" style={{ color: '#fff' }}>{t('inspectionWheels.title')}</ThemedText>
            <ThemedText type="small" style={{ color: MUTED }}>{coverage.covered.length + coverage.provisional.length}/{WHEEL_ANGLES.length}</ThemedText>
          </View>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
            <CoverageDiagram positions={WHEEL_POSITIONS} covered={coverage.covered} provisional={coverage.provisional} current={target} size={96} label={diagramLabel} onPick={(wheel) => setSelected(wheel)} />
            <View style={{ flex: 1, gap: 4 }}>
              <ThemedText type="smallBold" style={{ color: '#fff' }}>{t(`inspectionWheels.wheels.${target}`)}</ThemedText>
              <ThemedText type="small" style={{ color: MUTED }}>{t('inspectionWheels.crouch')}</ThemedText>
              {missing.length > 0 ? <ThemedText type="small" style={{ color: MUTED }}>{t('inspectionWheels.missing', { list: missing.map((w) => t(`inspectionWheels.wheels.${w}`)).join(', ') })}</ThemedText> : null}
              {coverage.provisional.length > 0 ? <ThemedText type="small" style={{ color: OUTLINE_COLORS.orange }}>{t('inspectionWheels.analysing')}</ThemedText> : null}
            </View>
          </View>
        </View>
        <View />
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
              {engine.hasTorch ? (
                <Pressable accessibilityRole="button" accessibilityState={{ selected: view.torchOn }} onPress={() => dispatch({ type: 'tapTorch', hasTorch: engine.hasTorch })} style={{ borderWidth: 1, borderColor: view.torchOn ? '#FFD666' : 'rgba(255,255,255,0.4)', borderRadius: 999, paddingHorizontal: 14, paddingVertical: 10 }}>
                  <ThemedText type="smallBold" style={{ color: view.torchOn ? '#FFD666' : '#fff' }}>{view.torchOn ? t('liveCapture.torchOn') : t('liveCapture.torchOff')}</ThemedText>
                </Pressable>
              ) : null}
            </View>
            <Pressable accessibilityRole="button" accessibilityLabel={t('liveCapture.capture')} accessibilityState={{ disabled: locked }} disabled={locked} onPress={() => void capture(false)} style={{ width: 76, height: 76, borderRadius: 38, borderWidth: 4, borderColor: outline, alignItems: 'center', justifyContent: 'center', opacity: locked ? 0.45 : 1 }}>
              {busy ? <ActivityIndicator color="#fff" /> : <View style={{ width: 56, height: 56, borderRadius: 28, backgroundColor: outline }} />}
            </Pressable>
            <View style={{ width: 96 }} />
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
