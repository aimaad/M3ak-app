// Série de photos guidées (roues, intérieur, gros plan) : caméra de l'app UNIQUEMENT, photo gardée sur le téléphone puis envoyée par la file.
import { CameraView, useCameraPermissions } from 'expo-camera';
import { useRef, useState } from 'react';
import { ActivityIndicator, Pressable, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Button } from '@/components/form';
import { ThemedText } from '@/components/themed-text';
import { useLanguage } from '@/i18n/use-language';

import type { EvidenceKind } from './evidence';
import { captureAndQueue } from './evidence-sync';
import { useEvidenceSync } from './use-evidence-sync';
import { listPhotosV2 } from './v2-api';

export type Shot = { key: string; angle: string; label: string; hint?: string };
/** `low` : cadre bas (roue, il faut se baisser) · `wide` : plein cadre · `box` : cadre du dommage (proportions données). */
export type Frame = { kind: 'low' | 'wide' } | { kind: 'box'; aspect: number };

type Props = {
  agencyId: string;
  inspectionId: string;
  shots: Shot[];
  evidenceKind: EvidenceKind;
  frame: Frame;
  title: string;
  findingId?: string | null;
  /** Appelé quand toutes les photos sont prises. */
  onDone: () => void;
};

export function ShotSequence({ agencyId, inspectionId, shots, evidenceKind, frame, title, findingId, onDone }: Props) {
  const { t } = useLanguage();
  const [permission, requestPermission] = useCameraPermissions();
  const cameraRef = useRef<CameraView>(null);
  const [index, setIndex] = useState(0);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');
  const { pending, syncNow } = useEvidenceSync(inspectionId);
  const shot = shots[index];

  async function take() {
    if (!cameraRef.current || busy || !shot) return;
    setBusy(true);
    setProblem('');
    try {
      const picture = await cameraRef.current.takePictureAsync({ quality: 0.92 });
      const photos = await listPhotosV2(inspectionId).catch(() => []);
      const item = await captureAndQueue({ agencyId, inspectionId, angle: shot.angle, kind: evidenceKind, pictureUri: picture.uri, serverSeqs: photos.filter((p) => p.angle === shot.angle).map((p) => p.seq), findingId });
      await syncNow();
      // Si le serveur a déjà jugé la photo et l'a refusée, on la refait ; s'il n'a pas encore répondu (hors ligne), on avance.
      const after = await listPhotosV2(inspectionId).catch(() => []);
      const mine = after.find((p) => p.angle === item.angle && p.seq === item.seq);
      if (mine?.validation === 'refusee') {
        setProblem(t('inspectionTour.retakeReason', { reason: t(`inspectionTour.reasons.${mine.rejectReason ?? 'blurry'}`) }));
      } else if (index + 1 >= shots.length) onDone();
      else setIndex(index + 1);
    } catch {
      setProblem(t('inspectionTour.captureError'));
    } finally {
      setBusy(false);
    }
  }

  if (!permission) return <ActivityIndicator style={{ flex: 1 }} />;
  if (!permission.granted) {
    return (
      <SafeAreaView className="flex-1 items-center justify-center gap-4 bg-background px-8">
        <ThemedText className="text-center">{t('inspectionTour.permission')}</ThemedText>
        <Button label={t('inspectionTour.grant')} onPress={requestPermission} />
      </SafeAreaView>
    );
  }

  const frameStyle =
    frame.kind === 'box' ? { width: '62%' as const, aspectRatio: frame.aspect, alignSelf: 'center' as const, marginTop: '35%' as const }
    : frame.kind === 'low' ? { width: '84%' as const, height: '30%' as const, alignSelf: 'center' as const, marginTop: '95%' as const }
    : null;

  return (
    <View className="flex-1 bg-black">
      <CameraView ref={cameraRef} style={{ flex: 1 }} facing="back" />
      <SafeAreaView className="absolute inset-0 justify-between" pointerEvents="box-none">
        <View className="gap-1 px-5 pt-2">
          <ThemedText type="smallBold" style={{ color: '#fff' }}>{title}</ThemedText>
          <ThemedText type="small" style={{ color: '#fff' }}>{index + 1}/{shots.length}</ThemedText>
        </View>
        {frameStyle ? <View pointerEvents="none" style={[{ position: 'absolute', left: 0, right: 0, top: 0, borderWidth: 3, borderColor: '#F5A623', borderRadius: 14 }, frameStyle]} /> : null}
        <View className="items-center gap-3 px-6 pb-6">
          <ThemedText type="smallBold" className="text-center" style={{ color: '#fff' }}>{shot?.label}</ThemedText>
          {shot?.hint ? <ThemedText type="small" className="text-center" style={{ color: 'rgba(255,255,255,0.85)' }}>{shot.hint}</ThemedText> : null}
          {problem ? <ThemedText type="small" className="text-center" style={{ color: '#F5A623' }}>{problem}</ThemedText> : null}
          {pending > 0 ? <ThemedText type="small" style={{ color: 'rgba(255,255,255,0.75)' }}>{t('inspectionTour.pending', { count: pending })}</ThemedText> : null}
          <Pressable disabled={busy} onPress={() => void take()} accessibilityLabel={t('inspectionInterior.shoot')} className="h-16 w-16 items-center justify-center rounded-full border-4 border-white bg-white/30">
            {busy ? <ActivityIndicator color="#fff" /> : null}
          </Pressable>
        </View>
      </SafeAreaView>
    </View>
  );
}
