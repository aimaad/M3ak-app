import * as ImagePicker from 'expo-image-picker';
import { useMemo, useState } from 'react';
import { Ionicons } from '@expo/vector-icons';
import { Alert, Image, Platform, Pressable, View } from 'react-native';
import { WebView } from 'react-native-webview';

import { HtmlFrame } from '@/components/html-frame';
import { Brand, Palette } from '@/constants/theme';
import { Field } from '@/features/customers/form/form-ui';
import { HText } from '@/features/dashboard/home-ui';
import { BlackButton, Card, Section } from '@/features/profile/profile-ui';
import { useSignedUrl } from '@/features/storage/hooks';
import { useLanguage } from '@/i18n/use-language';

import { AGENCY_ASSETS_BUCKET } from './api';
import { useRemoveAgencyStamp, useSaveAgencyStampConfig, useUploadAgencyStamp } from './hooks';
import { defaultStampConfig, parseStampConfig, stampSvg, STAMP_COLORS, STAMP_INK, STAMP_LIMITS, STAMP_SHAPES, type StampColor, type StampConfig, type StampShape } from './stamp';
import type { AgencyDetails } from './types';

const sameConfig = (a: StampConfig | null, b: StampConfig | null) => JSON.stringify(a) === JSON.stringify(b);

/**
 * Cachet de l'agence : un vrai tampon dessiné par M3ak (rond, rectangulaire ou ovale ; nom en arc, lignes au centre, ville),
 * aperçu en direct. On peut aussi utiliser la photo de son cachet physique à la place.
 * Le parent donne une `key` qui change avec le cachet enregistré : les réglages repartent alors de celui-ci.
 */
export function AgencyStampSettings({ agencyId, isOwner, details }: { agencyId: string; isOwner: boolean; details: AgencyDetails }) {
  const { t } = useLanguage();
  const saveConfig = useSaveAgencyStampConfig();
  const uploadStamp = useUploadAgencyStamp();
  const removeStamp = useRemoveAgencyStamp();
  const { data: photoUrl } = useSignedUrl(AGENCY_ASSETS_BUCKET, details.stampPath ?? undefined);

  const initial = useMemo(() => details.stampConfig ?? defaultStampConfig(details), [details]);
  const [shape, setShape] = useState<StampShape>(initial.shape);
  const [color, setColor] = useState<StampColor>(initial.color);
  const [title, setTitle] = useState(initial.title);
  const [address, setAddress] = useState(initial.address);
  const [tel, setTel] = useState(initial.tel);
  const [gsm, setGsm] = useState(initial.gsm);

  const draft = parseStampConfig({ v: 1, shape, color, title, address, tel, gsm });
  const hasPhoto = !!details.stampPath;
  const saved = !!details.stampConfig;
  const dirty = !!draft && !sameConfig(draft, details.stampConfig);
  const previewConfig = draft ?? initial;
  const xml = useMemo(() => stampSvg(previewConfig, 170), [previewConfig]);
  const previewHtml = useMemo(
    () => `<html><head><meta name="viewport" content="width=170, initial-scale=1, user-scalable=no" /><style>html,body{margin:0;padding:0;background:transparent;overflow:hidden}svg{display:block}</style></head><body>${xml}</body></html>`,
    [xml]
  );
  const previewHeight = Number(/height="(\d+)"/.exec(xml)?.[1] ?? 170);

  async function pickPhoto(source: 'library' | 'camera') {
    const permission = source === 'library' ? await ImagePicker.requestMediaLibraryPermissionsAsync() : await ImagePicker.requestCameraPermissionsAsync();
    if (!permission.granted) return;
    const result =
      source === 'library' ? await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.8 }) : await ImagePicker.launchCameraAsync({ quality: 0.8 });
    const uri = result.canceled ? null : result.assets[0]?.uri;
    if (!uri) return;
    try {
      await uploadStamp.mutateAsync({ agencyId, localUri: uri });
    } catch {
      Alert.alert(t('common.appName'), t('entreprise.stamp.error'));
    }
  }

  async function handleSave() {
    if (!draft) return;
    try {
      await saveConfig.mutateAsync({ agencyId, config: draft });
    } catch {
      Alert.alert(t('common.appName'), t('entreprise.stamp.error'));
    }
  }

  const INK = '#212528';
  const shapeIcon: Record<StampShape, keyof typeof Ionicons.glyphMap> = { round: 'radio-button-off', rect: 'square-outline', oval: 'ellipse-outline' };
  const lightPill = { flex: 1, minHeight: 48, borderRadius: 24, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, backgroundColor: '#F0F0EE' } as const;

  return (
    <Section title={t('entreprise.stamp.title')}>
      {/* La feuille : le cachet est posé comme sur un vrai contrat */}
      <View style={{ borderRadius: 24, backgroundColor: Brand.white, borderWidth: 1, borderColor: Palette.border, padding: 16, gap: 12, alignItems: 'center' }}>
        <View style={{ alignSelf: 'stretch', gap: 8 }}>
          <View style={{ height: 7, borderRadius: 4, backgroundColor: '#ECECE9', width: '55%' }} />
          <View style={{ height: 7, borderRadius: 4, backgroundColor: '#ECECE9', width: '90%' }} />
          <View style={{ height: 7, borderRadius: 4, backgroundColor: '#ECECE9', width: '75%' }} />
        </View>
        <View style={{ alignItems: 'center', justifyContent: 'center', minHeight: 150 }}>
          {hasPhoto ? (
            photoUrl ? <Image source={{ uri: photoUrl }} style={{ width: 150, height: 150 }} resizeMode="contain" /> : <HText size={13} color={Palette.textSecondary}>{t('entreprise.stamp.loading')}</HText>
          ) : Platform.OS === 'web' ? (
            <HtmlFrame html={previewHtml} style={{ width: 170, height: previewHeight, pointerEvents: 'none' }} />
          ) : (
            <WebView originWhitelist={['*']} source={{ html: previewHtml }} scrollEnabled={false} pointerEvents="none" opaque={false} style={{ width: 170, height: previewHeight, backgroundColor: 'transparent' }} />
          )}
        </View>
        <View style={{ alignSelf: 'stretch', height: 1, backgroundColor: '#E4E4E1' }} />
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 5, backgroundColor: saved || hasPhoto ? INK : '#FFF3EB' }}>
          <Ionicons name={saved || hasPhoto ? 'checkmark-circle' : 'time-outline'} size={14} color={saved || hasPhoto ? '#7BC47F' : '#A8431A'} />
          <HText weight="bold" size={12} color={saved || hasPhoto ? Brand.white : '#A8431A'} style={{ flexShrink: 1 }}>
            {hasPhoto ? t('entreprise.stamp.photoShort') : saved ? t('entreprise.stamp.savedShort') : t('entreprise.stamp.notSavedShort')}
          </HText>
        </View>
        {hasPhoto ? <HText size={12} color={Palette.textSecondary} style={{ textAlign: 'center' }}>{t('entreprise.stamp.photoActive')}</HText> : null}
      </View>

      {isOwner ? (
        <Card gap={16}>
          <View style={{ gap: 8 }}>
            <HText weight="bold" size={12} color={Brand.graphite}>{t('entreprise.stamp.shape')}</HText>
            <View style={{ flexDirection: 'row', gap: 8 }}>
              {STAMP_SHAPES.map((value) => {
                const on = shape === value;
                return (
                  <Pressable key={value} onPress={() => setShape(value)} accessibilityRole="button" accessibilityState={{ selected: on }} style={{ flex: 1, minHeight: 74, borderRadius: 18, alignItems: 'center', justifyContent: 'center', gap: 4, backgroundColor: on ? INK : '#F0F0EE' }}>
                    <Ionicons name={shapeIcon[value]} size={24} color={on ? Brand.white : Brand.graphite} />
                    <HText weight="bold" size={12} color={on ? Brand.white : Brand.graphite}>{t(`entreprise.stamp.shapes.${value}`)}</HText>
                  </Pressable>
                );
              })}
            </View>
          </View>

          <View style={{ gap: 8 }}>
            <HText weight="bold" size={12} color={Brand.graphite}>{t('entreprise.stamp.color')}</HText>
            <View style={{ flexDirection: 'row', gap: 16 }}>
              {STAMP_COLORS.map((value) => {
                const on = color === value;
                return (
                  <Pressable key={value} onPress={() => setColor(value)} accessibilityRole="button" accessibilityLabel={t(`entreprise.stamp.colors.${value}`)} accessibilityState={{ selected: on }} style={{ alignItems: 'center', gap: 4 }}>
                    <View style={{ width: 52, height: 52, borderRadius: 26, borderWidth: on ? 3 : 0, borderColor: '#CA531D', alignItems: 'center', justifyContent: 'center', backgroundColor: Brand.white }}>
                      <View style={{ width: on ? 38 : 46, height: on ? 38 : 46, borderRadius: 23, backgroundColor: STAMP_INK[value] }} />
                    </View>
                    <HText weight={on ? 'bold' : 'medium'} size={12} color={Brand.graphite}>{t(`entreprise.stamp.colors.${value}`)}</HText>
                  </Pressable>
                );
              })}
            </View>
          </View>

          <Field label={t('entreprise.stamp.titleLabel')} required value={title} onChangeText={(v) => setTitle(v.slice(0, STAMP_LIMITS.title))} autoCapitalize="characters" error={!title.trim() ? t('vehicle.form.errors.required') : undefined} />
          <Field label={t('entreprise.stamp.addressLabel')} value={address} onChangeText={(v) => setAddress(v.slice(0, STAMP_LIMITS.address))} placeholder={t('entreprise.stamp.addressPlaceholder')} />
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <Field flex label={t('entreprise.stamp.telLabel')} value={tel} onChangeText={(v) => setTel(v.slice(0, STAMP_LIMITS.phone))} keyboardType="phone-pad" mono />
            <Field flex label={t('entreprise.stamp.gsmLabel')} value={gsm} onChangeText={(v) => setGsm(v.slice(0, STAMP_LIMITS.phone))} keyboardType="phone-pad" mono />
          </View>
          <BlackButton
            label={saved && !dirty && !hasPhoto ? t('entreprise.stamp.upToDate') : hasPhoto ? t('entreprise.stamp.useGenerated') : t('entreprise.stamp.save')}
            onPress={handleSave}
            loading={saveConfig.isPending}
            disabled={!draft || (!dirty && !hasPhoto) || saveConfig.isPending}
          />
        </Card>
      ) : null}

      {isOwner ? (
        <Card gap={12}>
          <HText size={13} color={Palette.textSecondary}>{t('entreprise.stamp.photoHelp')}</HText>
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <Pressable onPress={() => pickPhoto('camera')} disabled={uploadStamp.isPending} accessibilityRole="button" style={{ ...lightPill, opacity: uploadStamp.isPending ? 0.5 : 1 }}>
              <Ionicons name="camera-outline" size={18} color={Brand.graphite} />
              <HText weight="bold" size={14} color={Brand.graphite}>{t('common.camera')}</HText>
            </Pressable>
            <Pressable onPress={() => pickPhoto('library')} disabled={uploadStamp.isPending} accessibilityRole="button" style={{ ...lightPill, opacity: uploadStamp.isPending ? 0.5 : 1 }}>
              <Ionicons name="images-outline" size={18} color={Brand.graphite} />
              <HText weight="bold" size={14} color={Brand.graphite}>{t('common.gallery')}</HText>
            </Pressable>
          </View>
          {hasPhoto || saved ? (
            <Pressable onPress={() => removeStamp.mutate(agencyId, { onError: () => Alert.alert(t('common.appName'), t('entreprise.stamp.error')) })} disabled={removeStamp.isPending} accessibilityRole="button" style={{ minHeight: 44, alignItems: 'center', justifyContent: 'center' }}>
              <HText weight="bold" size={13} color={Palette.textSecondary}>{t('entreprise.stamp.remove')}</HText>
            </Pressable>
          ) : null}
        </Card>
      ) : null}
    </Section>
  );
}
