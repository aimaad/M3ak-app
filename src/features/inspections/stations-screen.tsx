// Série de photos à faire dans l'ordre qu'on veut (les 4 roues, les 4 vues de l'intérieur) : écran sombre, contrôle de qualité en direct (build natif),
// flash, « Forcer la capture », refus expliqués par le serveur. On choisit la station (ordre libre) ou on suit l'ordre proposé.
// On ne passe à la suite que lorsque toutes les photos sont ENVOYÉES.
import type { ReactNode } from 'react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ThemedText } from '@/components/themed-text';
import { useLanguage } from '@/i18n/use-language';
import { safeBack } from '@/lib/navigation';

import type { EvidenceKind } from './evidence';
import { loadEvidenceQueue } from './evidence-queue-storage';
import { captureAndQueue } from './evidence-sync';
import type { UseCameraEngine } from './live-capture/engine';
import { OUTLINE_COLORS } from './live-capture/guidance';
import { buildMetadata, JPEG_QUALITY, orientedSize, resizeAction } from './live-capture/prepare';
import { DEFAULT_THRESHOLDS, type QualityThresholds } from './live-capture/quality';
import { sendGate } from './live-capture/send-gate';
import { computeStationCoverage, missingStations, nextStation, type StationCoverage } from './live-capture/stations';
import { useCaptureSession } from './live-capture/use-capture-session';
import { useEvidenceSync } from './use-evidence-sync';
import type { PhotoV2 } from './photo-progress';
import { listPhotosV2 } from './v2-api';

export type PickerArgs = { covered: readonly string[]; provisional: readonly string[]; current: string | null; size: number; onPick: (item: string) => void };

type Props = {
  inspectionId: string;
  agencyId: string;
  kind: EvidenceKind;
  /** Angles à photographier, dans l'ordre proposé. */
  items: readonly string[];
  title: string;
  /** Nom court de l'élément (« Roue avant droite »). */
  nameOf: (item: string) => string;
  /** Consigne de cadrage de l'élément. */
  hintOf: (item: string) => string;
  missingText: (list: string) => string;
  analysingText: string;
  allDoneTitle: string;
  allDoneHint: string;
  nextLabel: string;
  onNext: () => void;
  /** Moyen de choisir l'élément (schéma des roues, pastilles de l'intérieur). */
  renderPicker: (args: PickerArgs) => ReactNode;
  /** À quelle station une photo appartient VRAIMENT (vue reconnue par l'IA) ; par défaut, l'angle visé. */
  effectiveAngle?: (photo: PhotoV2) => string | null;
  /** Dernière station RECONNUE par l'IA, et le texte qui le dit à l'employé (« Dernière photo reconnue : Coffre »). */
  recognizedAngle?: (photos: readonly PhotoV2[]) => string | null;
  recognizedText?: (name: string) => string;
  /** Refaire UNE photo depuis le bilan de fin : l'écran s'ouvre sur cet élément et revient au bilan juste après la prise. */
  retake?: string;
  /** Netteté et luminosité seulement : aucune voiture entière à cadrer. */
  thresholds?: QualityThresholds;
  useEngine: UseCameraEngine;
};

const BG = '#0B0D0E';
const PANEL = 'rgba(11,13,14,0.72)';
const MUTED = 'rgba(255,255,255,0.7)';
const STATION_THRESHOLDS: QualityThresholds = { ...DEFAULT_THRESHOLDS, minEdgeDensity: 0, requireVehicle: false };

export function StationsScreen({ inspectionId, agencyId, kind, items, title, nameOf, hintOf, missingText, analysingText, allDoneTitle, allDoneHint, nextLabel, onNext, renderPicker, thresholds = STATION_THRESHOLDS, useEngine, retake, effectiveAngle, recognizedAngle, recognizedText }: Props) {
  const { t } = useLanguage();
  const [coverage, setCoverage] = useState<StationCoverage>({ covered: [], provisional: [], refused: {} });
  const [selected, setSelected] = useState<string | null>(retake ?? null);
  const [recognized, setRecognized] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const busyRef = useRef(false);

  const target = nextStation(items, coverage, selected);
  const allDone = target === null;
  const engine = useEngine({ analyze: !allDone });
  const { session, dispatch, view, guidance } = useCaptureSession({ engine, active: !allDone, resetKey: target ?? 'done', thresholds });

  const refresh = useCallback(async () => {
    const [server, queue] = await Promise.all([listPhotosV2(inspectionId), loadEvidenceQueue()]);
    setCoverage(computeStationCoverage(server, queue, inspectionId, items, kind, effectiveAngle));
    setRecognized(recognizedAngle ? recognizedAngle(server) : null);
  }, [inspectionId, items, kind, effectiveAngle, recognizedAngle]);
  const { pending, blocked, online, syncNow } = useEvidenceSync(inspectionId, refresh);
  const gate = sendGate({ pending, blocked, online });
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
        agencyId, inspectionId, angle: target, kind, pictureUri: file.uri, serverSeqs,
        override: { resize: resizeAction(size.width, size.height), quality: JPEG_QUALITY },
        meta: { ...buildMetadata(target, measured, new Date(), forced, engine.live) },
      });
      setSelected(null);
      void syncNow();
      await refresh();
      // Photo refaite depuis le bilan de fin : retour immédiat au bilan.
      if (retake) { safeBack(); return; }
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
          <ThemedText type="subtitle" style={{ color: '#fff' }}>{allDoneTitle}</ThemedText>
          {renderPicker({ covered: coverage.covered, provisional: coverage.provisional, current: null, size: 180, onPick: setSelected })}
          <ThemedText type="small" style={{ color: MUTED }}>{allDoneHint}</ThemedText>
          <SendNotice gate={gate} pending={pending} blocked={blocked} onRetry={() => void syncNow()} />
        </View>
        <Pressable accessibilityRole="button" onPress={onNext} className="rounded-full bg-primary" style={{ paddingVertical: 14, alignItems: 'center' }}>
          <ThemedText type="smallBold" style={{ color: '#fff' }}>{nextLabel}</ThemedText>
        </Pressable>
      </SafeAreaView>
    );
  }

  const outline = OUTLINE_COLORS[guidance.color];
  const locked = !guidance.canCapture || busy;
  const missing = missingStations(items, coverage);
  return (
    <View style={{ flex: 1, backgroundColor: BG }}>
      {engine.renderCamera({ torchOn: view.torchOn })}
      <SafeAreaView style={{ position: 'absolute', top: 0, bottom: 0, left: 0, right: 0, justifyContent: 'space-between' }} pointerEvents="box-none">
        <View style={{ gap: 8, paddingHorizontal: 16, paddingTop: 6, paddingBottom: 10, backgroundColor: PANEL }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
            <Pressable accessibilityRole="button" accessibilityLabel={t('liveCapture.close')} hitSlop={12} onPress={() => safeBack()}><ThemedText type="smallBold" style={{ color: '#fff' }}>✕</ThemedText></Pressable>
            <ThemedText type="smallBold" style={{ color: '#fff' }}>{title}</ThemedText>
            <ThemedText type="small" style={{ color: MUTED }}>{coverage.covered.length + coverage.provisional.length}/{items.length}</ThemedText>
          </View>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
            {renderPicker({ covered: coverage.covered, provisional: coverage.provisional, current: target, size: 96, onPick: setSelected })}
            <View style={{ flex: 1, gap: 4 }}>
              <ThemedText type="smallBold" style={{ color: '#fff' }}>{nameOf(target)}</ThemedText>
              <ThemedText type="small" style={{ color: MUTED }}>{hintOf(target)}</ThemedText>
              {recognized && recognizedText ? <ThemedText type="small" style={{ color: OUTLINE_COLORS.green }}>{recognizedText(nameOf(recognized))}</ThemedText> : null}
              {missing.length > 0 ? <ThemedText type="small" style={{ color: MUTED }}>{missingText(missing.map(nameOf).join(', '))}</ThemedText> : null}
              {coverage.provisional.length > 0 ? <ThemedText type="small" style={{ color: OUTLINE_COLORS.orange }}>{analysingText}</ThemedText> : null}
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
          <SendNotice gate={gate} pending={pending} blocked={blocked} compact onRetry={() => void syncNow()} />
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

/** Où en est l'envoi des photos : en cours (on attend), bloqué (réessayer), sans réseau (on peut continuer). */
export function SendNotice({ gate, pending, blocked, compact = false, onRetry }: { gate: ReturnType<typeof sendGate>; pending: number; blocked: number; compact?: boolean; onRetry: () => void }) {
  const { t } = useLanguage();
  if (gate === 'ready') return compact ? null : <ThemedText type="small" style={{ color: OUTLINE_COLORS.green }}>{t('liveCapture.send.done')}</ThemedText>;
  if (gate === 'sending') return <ThemedText type="small" className="text-center" style={{ color: OUTLINE_COLORS.orange }}>{t('liveCapture.send.sending', { count: pending })}</ThemedText>;
  if (gate === 'offline') return <ThemedText type="small" className="text-center" style={{ color: OUTLINE_COLORS.orange }}>{t('liveCapture.send.offline', { count: pending + blocked })}</ThemedText>;
  return (
    <View className="items-center gap-1">
      <ThemedText type="small" className="text-center" style={{ color: OUTLINE_COLORS.red }}>{t('liveCapture.send.blocked', { count: blocked })}</ThemedText>
      <Pressable accessibilityRole="button" hitSlop={8} onPress={onRetry}><ThemedText type="smallBold" style={{ color: '#fff', textDecorationLine: 'underline' }}>{t('liveCapture.send.retry')}</ThemedText></Pressable>
    </View>
  );
}
