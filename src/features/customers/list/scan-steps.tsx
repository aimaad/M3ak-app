import { Ionicons } from '@expo/vector-icons';
import { Image, Pressable, View } from 'react-native';

import { Brand, Palette } from '@/constants/theme';
import { HText } from '@/features/dashboard/home-ui';
import { useLanguage } from '@/i18n/use-language';

type Face = 'recto' | 'verso';
const INK = '#212528';

export function ScanProgress({ count }: { count: number }) {
  const { t } = useLanguage();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
      <HText size={13} color={Palette.textSecondary}>{t('customer.scan.progress', { count })}</HText>
      <View style={{ flexDirection: 'row', gap: 6 }}>
        {[0, 1].map((i) => <View key={i} style={{ width: 28, height: 5, borderRadius: 3, backgroundColor: i < count ? '#EC7A45' : '#D8D8D5' }} />)}
      </View>
    </View>
  );
}

function RoundAction({ icon, label, dark, onPress }: { icon: keyof typeof Ionicons.glyphMap; label: string; dark?: boolean; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={label} style={{ flex: 1, minHeight: 84, borderRadius: 18, backgroundColor: '#F4F4F2', alignItems: 'center', justifyContent: 'center', gap: 6 }}>
      <View style={{ width: 38, height: 38, borderRadius: 19, backgroundColor: dark ? INK : Brand.white, alignItems: 'center', justifyContent: 'center' }}>
        <Ionicons name={icon} size={18} color={dark ? Brand.white : Brand.graphite} />
      </View>
      <HText weight="bold" size={13} color={Brand.graphite}>{label}</HText>
    </Pressable>
  );
}

/** Une face du permis : carte numérotée ; contour noir quand c'est la face en cours ; aperçu + « Reprendre » une fois la photo prise. */
export function FaceCard({ face, index, uri, current, onPick }: { face: Face; index: number; uri: string | null; current: boolean; onPick: (source: 'camera' | 'library') => void }) {
  const { t } = useLanguage();
  return (
    <View style={{ borderRadius: 24, backgroundColor: Brand.white, borderWidth: current ? 2 : 1, borderColor: current ? INK : Palette.border, padding: 14, gap: 12 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        <View style={{ width: 28, height: 28, borderRadius: 14, backgroundColor: current || uri ? INK : '#E6E6E3', alignItems: 'center', justifyContent: 'center' }}>
          <HText weight="bold" size={13} color={current || uri ? Brand.white : Palette.textSecondary}>{index}</HText>
        </View>
        <View style={{ flex: 1, minWidth: 0 }}>
          <HText font="display" weight="bold" size={17} color={Brand.graphite}>{t(`vehicle.quickCreate.face.${face}`)}</HText>
          <HText size={12} color={Palette.textSecondary}>{t(`customer.scan.${face}Sub`)}</HText>
        </View>
      </View>
      {uri ? (
        <View style={{ gap: 10 }}>
          <Image source={{ uri }} resizeMode="cover" style={{ width: '100%', height: 150, borderRadius: 16, backgroundColor: '#EEE' }} />
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, borderRadius: 14, paddingHorizontal: 10, minHeight: 30, backgroundColor: '#F0F0EE' }}>
              <Ionicons name="checkmark-circle" size={15} color={Brand.graphite} />
              <HText weight="bold" size={12} color={Brand.graphite}>{t('customer.scan.taken')}</HText>
            </View>
            <Pressable onPress={() => onPick('camera')} accessibilityRole="button" style={{ minHeight: 40, paddingHorizontal: 16, borderRadius: 20, backgroundColor: '#F0F0EE', justifyContent: 'center' }}>
              <HText weight="bold" size={13} color={Brand.graphite}>{t('vehicle.quickCreate.photoChange')}</HText>
            </Pressable>
          </View>
        </View>
      ) : (
        <View style={{ flexDirection: 'row', gap: 10 }}>
          <RoundAction icon="camera-outline" label={t('common.camera')} dark onPress={() => onPick('camera')} />
          <RoundAction icon="image-outline" label={t('common.gallery')} onPress={() => onPick('library')} />
        </View>
      )}
    </View>
  );
}

export function TipPills() {
  const { t } = useLanguage();
  const tips: [keyof typeof Ionicons.glyphMap, string][] = [['layers-outline', 'flat'], ['sunny-outline', 'light'], ['scan-outline', 'frame']];
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
      {tips.map(([icon, key]) => (
        <View key={key} style={{ flexDirection: 'row', alignItems: 'center', gap: 6, borderRadius: 14, paddingHorizontal: 12, minHeight: 34, backgroundColor: Brand.white, borderWidth: 1, borderColor: Palette.border }}>
          <Ionicons name={icon} size={14} color={Brand.graphite} />
          <HText size={12} color={Brand.graphite}>{t(`customer.scan.tips.${key}`)}</HText>
        </View>
      ))}
    </View>
  );
}

/** « Analyser le permis » : grisé tant que les deux faces manquent, ensuite noir avec une étincelle orange. */
export function AnalyzeButton({ ready, hint, onPress }: { ready: boolean; hint: string; onPress: () => void }) {
  const { t } = useLanguage();
  return (
    <View style={{ gap: 8 }}>
      <Pressable onPress={onPress} disabled={!ready} accessibilityRole="button" accessibilityState={{ disabled: !ready }} style={{ minHeight: 56, borderRadius: 20, backgroundColor: ready ? INK : '#DADAD7', alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 10 }}>
        <Ionicons name="sparkles" size={18} color={ready ? '#EC7A45' : '#9A9A97'} />
        <HText weight="bold" size={16} color={ready ? Brand.white : '#9A9A97'}>{t('customer.ocr.analyzeBoth')}</HText>
      </Pressable>
      <HText size={12} color={Palette.textSecondary} style={{ textAlign: 'center' }}>{hint}</HText>
    </View>
  );
}

export function PrivacyNote({ text }: { text: string }) {
  return (
    <View style={{ flexDirection: 'row', gap: 10, borderRadius: 16, padding: 12, backgroundColor: '#ECECEA' }}>
      <Ionicons name="lock-closed-outline" size={14} color={Palette.textSecondary} style={{ marginTop: 2 }} />
      <HText size={11} color={Palette.textSecondary} style={{ flex: 1 }}>{text}</HText>
    </View>
  );
}
