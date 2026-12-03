import * as ImageManipulator from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';
import { useState } from 'react';
import { ActivityIndicator, Image, Pressable, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Button } from '@/components/button';
import { Card } from '@/components/card';
import { ScreenHeader } from '@/components/screen-header';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Brand, Palette } from '@/constants/theme';
import { useMyAgency } from '@/features/agency/hooks';
import { LAB_MODES, LabError, runAiLab, type LabMode, type LabResult } from '@/features/inspections/ai-lab';
import { findingLine } from '@/features/inspections/damage-text';
import { boxStyle } from '@/features/inspections/finding-box';
import { useLanguage } from '@/i18n/use-language';

const MAX_SIDE = 1080; // comme les photos de l'inspection réelle

/** Banc d'essai : on choisit une photo et un type de contrôle, l'IA répond comme dans l'inspection, sans rien enregistrer. */
export default function AiLabScreen() {
  const { t } = useLanguage();
  const membership = useMyAgency().data;
  const allowed = membership?.role === 'owner' || membership?.role === 'manager';
  const [mode, setMode] = useState<LabMode>('carrosserie');
  const [photo, setPhoto] = useState<{ uri: string; base64: string; width: number; height: number } | null>(null);
  const [before, setBefore] = useState<{ uri: string; base64: string; width: number; height: number } | null>(null);
  const [result, setResult] = useState<LabResult | null>(null);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function pick(camera: boolean, target: 'after' | 'before' = 'after') {
    setError(null);
    setResult(null);
    const options: ImagePicker.ImagePickerOptions = { mediaTypes: ['images'], quality: 1 };
    const picked = camera ? await ImagePicker.launchCameraAsync(options) : await ImagePicker.launchImageLibraryAsync(options);
    if (picked.canceled || !picked.assets[0]) return;
    const asset = picked.assets[0];
    const landscape = asset.width >= asset.height;
    const out = await ImageManipulator.manipulateAsync(asset.uri, [{ resize: landscape ? { width: Math.min(MAX_SIDE, asset.width) } : { height: Math.min(MAX_SIDE, asset.height) } }], { compress: 0.85, format: ImageManipulator.SaveFormat.JPEG, base64: true });
    if (out.base64) (target === 'before' ? setBefore : setPhoto)({ uri: out.uri, base64: out.base64, width: out.width, height: out.height });
  }

  async function analyse() {
    if (!photo || !membership || (mode === 'comparaison' && !before)) return;
    setRunning(true);
    setError(null);
    setResult(null);
    try {
      setResult(await runAiLab(membership.agencyId, mode, photo.base64, before?.base64));
    } catch (cause) {
      setError(cause instanceof LabError ? cause.code : 'unknown');
    } finally {
      setRunning(false);
    }
  }

  const levelLabel = (level: string) => (level === 'propre' || level === 'sale' || level === 'tres_sale' ? t(`retour.levels.${level}`) : t('aiLab.unknown'));

  return (
    <ThemedView className="flex-1">
      <SafeAreaView className="w-full flex-1" edges={['top', 'left', 'right']}>
        <ScreenHeader title={t('aiLab.title')} showBack />
        {!allowed ? <ThemedText type="small" themeColor="textSecondary" className="px-6">{t('aiLab.notAllowed')}</ThemedText> : (
          <ScrollView contentContainerClassName="gap-4 px-6 pb-12">
            <ThemedText type="small" themeColor="textSecondary">{t('aiLab.intro')}</ThemedText>
            <View className="flex-row flex-wrap gap-2">
              {LAB_MODES.map((key) => (
                <Pressable key={key} onPress={() => { setMode(key); setResult(null); }} accessibilityRole="radio" accessibilityState={{ selected: mode === key }} className="items-center rounded-2xl border px-3 py-3" style={{ borderColor: mode === key ? Brand.orange : Palette.border, backgroundColor: mode === key ? Palette.warningSoft : undefined }}>
                  <ThemedText type="smallBold">{t(`aiLab.modes.${key}`)}</ThemedText>
                </Pressable>
              ))}
            </View>
            {mode === 'comparaison' ? (
              <View className="gap-2">
                <ThemedText type="smallBold">{t('aiLab.beforePhoto')}</ThemedText>
                <View className="flex-row gap-2">
                  <View className="flex-1"><Button label={t('aiLab.pick')} variant="secondary" icon="images-outline" onPress={() => void pick(false, 'before')} /></View>
                  <View className="flex-1"><Button label={t('aiLab.take')} variant="secondary" icon="camera-outline" onPress={() => void pick(true, 'before')} /></View>
                </View>
                {before ? <Image source={{ uri: before.uri }} style={{ width: '100%', aspectRatio: before.width / before.height, borderRadius: 16 }} resizeMode="cover" /> : null}
                <ThemedText type="smallBold">{t('aiLab.afterPhoto')}</ThemedText>
              </View>
            ) : null}
            <View className="flex-row gap-2">
              <View className="flex-1"><Button label={t('aiLab.pick')} variant="secondary" icon="images-outline" onPress={() => void pick(false)} /></View>
              <View className="flex-1"><Button label={t('aiLab.take')} variant="secondary" icon="camera-outline" onPress={() => void pick(true)} /></View>
            </View>
            {photo ? (
              <View style={{ width: '100%', aspectRatio: photo.width / photo.height, borderRadius: 16, overflow: 'hidden' }}>
                <Image source={{ uri: photo.uri }} style={{ width: '100%', height: '100%' }} resizeMode="cover" />
                {(result?.findings ?? []).map((finding, index) => finding.bbox ? (
                  <View key={index} pointerEvents="none" style={{ position: 'absolute', ...boxStyle(finding.bbox), borderWidth: 3, borderColor: finding.toVerify ? '#F5A623' : Palette.error, borderRadius: 6 }} />
                ) : null)}
              </View>
            ) : null}
            {photo && (mode !== 'comparaison' || before) ? <Button label={running ? t('aiLab.running') : t('aiLab.analyse')} icon="sparkles-outline" loading={running} disabled={running} onPress={analyse} /> : null}
            {running ? <ActivityIndicator color={Palette.primary} /> : null}
            {error ? <ThemedText type="small" style={{ color: Palette.error }}>{error === 'ai_limit' ? t('aiLab.limit') : `${t('aiLab.error')} (${error})`}</ThemedText> : null}

            {result ? (
              <View className="gap-3">
                {result.mode === 'interieur' && result.interior ? (
                  <Card className="gap-1">
                    <ThemedText type="smallBold">{t('aiLab.cleanliness')}</ThemedText>
                    <ThemedText type="subtitle" style={{ color: result.interior.cleanliness === 'propre' ? Palette.success : Palette.warning }}>{levelLabel(result.interior.cleanliness)}</ThemedText>
                    {result.interior.reason ? <ThemedText type="small">{result.interior.reason}</ThemedText> : null}
                    <ThemedText type="small" themeColor="textSecondary">{`${t('aiLab.view')} : ${result.interior.view}`}</ThemedText>
                  </Card>
                ) : (
                  <>
                    <ThemedText type="smallBold">{`${t('aiLab.found')} (${result.findings?.length ?? 0})`}</ThemedText>
                    {(result.findings ?? []).length === 0 ? <ThemedText type="small" themeColor="textSecondary">{t('aiLab.nothing')}</ThemedText> : null}
                    {(result.findings ?? []).map((finding, index) => (
                      <Card key={index} className="gap-1">
                        <ThemedText type="smallBold">{findingLine({ zone: finding.zone, type: finding.type, gravite: finding.severity }, t)}</ThemedText>
                        <ThemedText type="small" style={{ color: finding.toVerify ? Palette.warning : Palette.error }}>
                          {`${result.mode === 'comparaison' ? `${finding.isNew ? t('aiLab.isNew') : t('aiLab.alreadyThere')} · ` : ''}${finding.toVerify ? t('aiLab.toVerify') : t('aiLab.certain')} · ${t('inspectionReportV2.confidence', { value: Math.round(finding.confidence * 100) })}`}
                        </ThemedText>
                      </Card>
                    ))}
                    {result.difficultConditions ? <ThemedText type="small" style={{ color: Palette.warning }}>{`${t('aiLab.difficult')}${result.reason ? ` : ${result.reason}` : ''}`}</ThemedText> : null}
                  </>
                )}
                <ThemedText type="small" themeColor="textSecondary">{`${t('aiLab.model')} : ${result.model} · ${result.promptVersion}${result.costUsd != null ? ` · ~${result.costUsd.toFixed(4)} $` : ''}`}</ThemedText>
              </View>
            ) : null}
          </ScrollView>
        )}
      </SafeAreaView>
    </ThemedView>
  );
}
