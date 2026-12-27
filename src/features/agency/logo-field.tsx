import * as ImagePicker from 'expo-image-picker';
import { useRef, useState } from 'react';
import { Ionicons } from '@expo/vector-icons';
import { ActivityIndicator, Image, Pressable, View } from 'react-native';
import Svg, { Circle, Defs, LinearGradient, Stop } from 'react-native-svg';

import { ProgressBar } from '@/components/progress-bar';
import { Brand, Palette } from '@/constants/theme';
import { HText } from '@/features/dashboard/home-ui';
import { shrinkImageForUpload } from '@/features/storage/api';
import { useCachedImage } from '@/features/storage/cached-image';
import { useLanguage } from '@/i18n/use-language';

import { AGENCY_ASSETS_BUCKET } from './api';
import { useUploadAgencyLogo } from './hooks';
import { logoContentType, logoUploadErrorCode, validateLogoAsset } from './logo-validation';

const INK = '#212528';
/** Un logo s'imprime en petit sur le contrat : 512 px suffisent, et le fichier est beaucoup plus léger donc part plus vite. */
const LOGO_MAX_SIDE = 512;

type Phase = 'idle' | 'checking' | 'uploading' | 'saving' | 'done' | 'error';

/** Part de la barre : vérification 0-10 %, envoi 10-90 %, enregistrement 90-100 %. */
function barFraction(phase: Phase, uploadFraction: number): number {
  if (phase === 'checking') return 0.05;
  if (phase === 'uploading') return 0.1 + 0.78 * uploadFraction; // jamais 100 % avant la réponse du serveur
  if (phase === 'saving') return 0.95;
  if (phase === 'done') return 1;
  return 0;
}

/**
 * Logo de l'agence : obligatoire (il s'affiche en haut de chaque contrat PDF). Barre de chargement pendant l'envoi,
 * erreurs expliquées en une phrase avec un bouton « Réessayer ».
 */
export function LogoField({ agencyId, logoPath, canEdit, initial, name, city }: { agencyId: string; logoPath: string | null; canEdit: boolean; initial: string; name?: string; city?: string }) {
  const { t } = useLanguage();
  const upload = useUploadAgencyLogo();
  const currentUrl = useCachedImage(AGENCY_ASSETS_BUCKET, logoPath ?? undefined);

  const [phase, setPhase] = useState<Phase>('idle');
  const [uploadFraction, setUploadFraction] = useState(0);
  const [picked, setPicked] = useState<{ uri: string } | null>(null);
  const [errorKey, setErrorKey] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const busy = phase === 'checking' || phase === 'uploading' || phase === 'saving';
  const missing = !logoPath && phase !== 'done';

  async function send(uri: string) {
    setErrorKey(null);
    setPhase('checking');
    setUploadFraction(0);
    const controller = new AbortController();
    abortRef.current = controller;
    try {
      await upload.mutateAsync({
        agencyId,
        localUri: uri,
        signal: controller.signal,
        onProgress: (progress) => {
          if (progress.stage === 'uploading') {
            setPhase('uploading');
            setUploadFraction(progress.fraction);
          } else if (progress.stage === 'done') {
            setPhase('saving');
          }
        },
      });
      setPhase('done');
      setPicked(null);
    } catch (error) {
      const code = logoUploadErrorCode(error);
      if (code === 'cancelled') {
        setPhase('idle');
        setPicked(null);
        return;
      }
      setErrorKey(`entreprise.logo.errors.${code}`);
      setPhase('error');
    } finally {
      abortRef.current = null;
    }
  }

  async function pick(source: 'camera' | 'library') {
    const permission = source === 'camera' ? await ImagePicker.requestCameraPermissionsAsync() : await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) {
      setErrorKey('entreprise.logo.errors.permissionPhotos');
      setPhase('error');
      return;
    }
    const result =
      source === 'camera'
        ? await ImagePicker.launchCameraAsync({ quality: 0.9 })
        : await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.9 });
    const asset = result.canceled ? null : result.assets[0];
    if (!asset) return;

    setPicked({ uri: asset.uri });
    const problem = validateLogoAsset({ uri: asset.uri, width: asset.width, height: asset.height, fileSize: asset.fileSize, mimeType: asset.mimeType });
    if (problem) {
      setErrorKey(`entreprise.logo.errors.${problem}`);
      setPhase('error');
      return;
    }
    const type = logoContentType({ uri: asset.uri, mimeType: asset.mimeType }) ?? 'image/jpeg';
    const small = await shrinkImageForUpload(asset.uri, type, asset.width, asset.height, LOGO_MAX_SIDE);
    setPicked({ uri: small.uri });
    await send(small.uri);
  }

  const shownUri = picked?.uri ?? currentUrl ?? null;
  const retryable = !!picked && !!errorKey && ['entreprise.logo.errors.network', 'entreprise.logo.errors.timeout', 'entreprise.logo.errors.failed'].includes(errorKey);
  const statusText = missing ? t('entreprise.logo.required') : t('entreprise.logo.ok');

  return (
    <View style={{ paddingHorizontal: 20, gap: 12 }}>
      {/* Carte sombre : le logo dans un anneau orange, touchable pour le changer */}
      <View style={{ borderRadius: 30, backgroundColor: INK, padding: 20, alignItems: 'center', gap: 14 }}>
        <Pressable onPress={() => pick('library')} disabled={!canEdit || busy} accessibilityRole="button" accessibilityLabel={logoPath ? t('entreprise.logo.change') : t('entreprise.logo.add')}
          style={{ width: 144, height: 144, alignItems: 'center', justifyContent: 'center' }}>
          <Svg width={144} height={144} style={{ position: 'absolute' }}>
            <Defs><LinearGradient id="logoring" x1="0" y1="0" x2="1" y2="1"><Stop offset="0" stopColor="#F9A777" /><Stop offset="1" stopColor="#CA531D" /></LinearGradient></Defs>
            <Circle cx={72} cy={72} r={69} stroke="url(#logoring)" strokeWidth={4} fill="none" strokeDasharray={shownUri ? undefined : '8 8'} />
          </Svg>
          <View style={{ width: 120, height: 120, borderRadius: 60, backgroundColor: Brand.white, alignItems: 'center', justifyContent: 'center', overflow: 'hidden', opacity: busy ? 0.6 : 1 }}>
            {shownUri ? (
              <Image source={{ uri: shownUri }} style={{ width: 104, height: 104 }} resizeMode="contain" />
            ) : (
              <HText font="display" weight="bold" size={44} color="#CA531D">{initial}</HText>
            )}
          </View>
          {canEdit ? (
            <View style={{ position: 'absolute', right: 4, bottom: 4, width: 38, height: 38, borderRadius: 19, backgroundColor: '#CA531D', borderWidth: 3, borderColor: INK, alignItems: 'center', justifyContent: 'center' }}>
              {busy ? <ActivityIndicator size="small" color="#FFFFFF" /> : <Ionicons name={shownUri ? 'camera' : 'add'} size={17} color="#FFFFFF" />}
            </View>
          ) : null}
        </Pressable>

        <View style={{ alignItems: 'center', gap: 8 }}>
          {name ? <HText font="display" weight="bold" size={22} color={Brand.white} style={{ textAlign: 'center' }} numberOfLines={2}>{name}</HText> : null}
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 5, backgroundColor: missing ? '#CA531D' : 'rgba(255,255,255,0.14)' }}>
            <Ionicons name={missing ? 'alert-circle' : 'checkmark-circle'} size={14} color={missing ? Brand.white : '#7BC47F'} />
            <HText weight="bold" size={12} color={Brand.white}>{statusText}</HText>
          </View>
        </View>

        {missing && phase === 'idle' ? (
          <HText size={13} color="rgba(255,255,255,0.75)" style={{ textAlign: 'center' }}>{canEdit ? t('entreprise.logo.missingOwner') : t('entreprise.logo.missingOther')}</HText>
        ) : null}

        {canEdit ? (
          <View style={{ flexDirection: 'row', gap: 10, alignSelf: 'stretch' }}>
            <Pressable onPress={() => pick('camera')} disabled={busy} accessibilityRole="button" style={{ flex: 1, minHeight: 48, borderRadius: 24, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, backgroundColor: 'rgba(255,255,255,0.12)', opacity: busy ? 0.5 : 1 }}>
              <Ionicons name="camera-outline" size={18} color={Brand.white} />
              <HText weight="bold" size={14} color={Brand.white}>{t('common.camera')}</HText>
            </Pressable>
            <Pressable onPress={() => pick('library')} disabled={busy} accessibilityRole="button" style={{ flex: 1, minHeight: 48, borderRadius: 24, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, backgroundColor: '#CA531D', opacity: busy ? 0.5 : 1 }}>
              <Ionicons name="images-outline" size={18} color={Brand.white} />
              <HText weight="bold" size={14} color={Brand.white}>{logoPath ? t('entreprise.logo.change') : t('entreprise.logo.add')}</HText>
            </Pressable>
          </View>
        ) : null}

        {busy ? (
          <View style={{ alignSelf: 'stretch', gap: 8 }}>
            <ProgressBar fraction={barFraction(phase, uploadFraction)} />
            <HText size={12} color="rgba(255,255,255,0.75)" style={{ textAlign: 'center' }}>
              {phase === 'checking'
                ? t('entreprise.logo.stageChecking')
                : phase === 'uploading' && uploadFraction >= 1
                  ? t('entreprise.logo.stageWaiting')
                  : phase === 'uploading'
                    ? t('entreprise.logo.stageUploading', { percent: Math.round(uploadFraction * 100) })
                    : t('entreprise.logo.stageSaving')}
            </HText>
            <Pressable onPress={() => abortRef.current?.abort()} accessibilityRole="button" style={{ minHeight: 40, alignItems: 'center', justifyContent: 'center' }}>
              <HText weight="bold" size={13} color={Brand.white}>{t('entreprise.logo.cancel')}</HText>
            </Pressable>
          </View>
        ) : null}

        {phase === 'done' ? <HText weight="bold" size={13} color="#7BC47F" style={{ textAlign: 'center' }}>{t('entreprise.logo.saved')}</HText> : null}
      </View>

      {phase === 'error' && errorKey ? (
        <View style={{ borderRadius: 18, padding: 14, gap: 10, backgroundColor: '#FFF3EB', borderWidth: 1, borderColor: '#EC7A45' }}>
          <HText size={13} weight="semibold" color="#A8431A">{t(errorKey)}</HText>
          {retryable && picked ? (
            <Pressable onPress={() => send(picked.uri)} accessibilityRole="button" style={{ minHeight: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: INK }}>
              <HText weight="bold" size={14} color={Brand.white}>{t('entreprise.logo.retry')}</HText>
            </Pressable>
          ) : null}
        </View>
      ) : null}

      {/* Aperçu : où le logo apparaît */}
      <View style={{ borderRadius: 22, backgroundColor: Brand.white, borderWidth: 1, borderColor: Palette.border, padding: 14, gap: 10 }}>
        <HText weight="bold" size={12} color={Palette.textSecondary}>{t('entreprise.logo.previewTitle')}</HText>
        <View style={{ borderRadius: 14, backgroundColor: '#F7F7F5', padding: 12, gap: 10 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
            <View style={{ width: 44, height: 44, borderRadius: 10, backgroundColor: Brand.white, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' }}>
              {shownUri ? <Image source={{ uri: shownUri }} style={{ width: 38, height: 38 }} resizeMode="contain" /> : <HText weight="bold" size={18} color="#CA531D">{initial}</HText>}
            </View>
            <View style={{ flex: 1, minWidth: 0 }}>
              <HText weight="bold" size={13} color={Brand.graphite} numberOfLines={1}>{name || t('entreprise.logo.previewName')}</HText>
              {city ? <HText size={11} color={Palette.textSecondary} numberOfLines={1}>{city}</HText> : null}
            </View>
          </View>
          <View style={{ height: 6, borderRadius: 3, backgroundColor: '#E4E4E1', width: '90%' }} />
          <View style={{ height: 6, borderRadius: 3, backgroundColor: '#E4E4E1', width: '70%' }} />
          <View style={{ height: 6, borderRadius: 3, backgroundColor: '#E4E4E1', width: '80%' }} />
        </View>
        <HText size={12} color={Palette.textSecondary}>{t('entreprise.logo.help')}</HText>
      </View>
    </View>
  );
}
