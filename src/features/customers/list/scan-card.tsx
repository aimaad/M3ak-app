import { Ionicons } from '@expo/vector-icons';
import { useEffect, useState } from 'react';
import { Animated, Easing, Pressable, View } from 'react-native';

import { NextChevron } from '@/components/next-chevron';
import { Brand, Palette } from '@/constants/theme';
import { HText } from '@/features/dashboard/home-ui';
import { useLanguage } from '@/i18n/use-language';

const INK = '#212528';
const ORANGE = '#EC7A45';

/** Permis illustré (pas de vraie photo) dans un viseur orange, avec une ligne de scan qui monte et descend. */
export function LicenceIllustration() {
  const [y] = useState(() => new Animated.Value(0));
  useEffect(() => {
    const loop = Animated.loop(Animated.sequence([
      Animated.timing(y, { toValue: 1, duration: 1600, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
      Animated.timing(y, { toValue: 0, duration: 1600, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
    ]));
    loop.start();
    return () => loop.stop();
  }, [y]);
  const corner = (pos: object) => <View style={[{ position: 'absolute', width: 22, height: 22, borderColor: ORANGE, borderWidth: 3 }, pos]} />;
  return (
    <View style={{ height: 190, alignItems: 'center', justifyContent: 'center' }} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <View style={{ width: 230, height: 146, borderRadius: 14, backgroundColor: '#F1E4D6', transform: [{ rotate: '-6deg' }], padding: 12, flexDirection: 'row', gap: 10 }}>
        <View style={{ width: 52, height: 66, borderRadius: 6, backgroundColor: '#CDB8A3' }} />
        <View style={{ flex: 1, gap: 7, paddingTop: 4 }}>
          {[0.9, 0.7, 0.8, 0.5].map((w, i) => <View key={i} style={{ height: 6, width: `${w * 100}%`, borderRadius: 3, backgroundColor: '#D8C6B3' }} />)}
        </View>
        <View style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: 22, borderBottomLeftRadius: 14, borderBottomRightRadius: 14, backgroundColor: ORANGE, opacity: 0.85 }} />
      </View>
      <View style={{ position: 'absolute', width: 250, height: 160 }}>
        {corner({ top: 0, left: 0, borderRightWidth: 0, borderBottomWidth: 0, borderTopLeftRadius: 8 })}
        {corner({ top: 0, right: 0, borderLeftWidth: 0, borderBottomWidth: 0, borderTopRightRadius: 8 })}
        {corner({ bottom: 0, left: 0, borderRightWidth: 0, borderTopWidth: 0, borderBottomLeftRadius: 8 })}
        {corner({ bottom: 0, right: 0, borderLeftWidth: 0, borderTopWidth: 0, borderBottomRightRadius: 8 })}
        <Animated.View style={{ position: 'absolute', left: 8, right: 8, top: 0, height: 2, backgroundColor: ORANGE, transform: [{ translateY: y.interpolate({ inputRange: [0, 1], outputRange: [10, 148] }) }] }} />
      </View>
    </View>
  );
}

export function ScanCard({ disabled, onScan, notice }: { disabled: boolean; onScan: () => void; notice: React.ReactNode }) {
  const { t } = useLanguage();
  return (
    <View style={{ borderRadius: 30, backgroundColor: INK, padding: 20, gap: 12, overflow: 'hidden' }}>
      <LicenceIllustration />
      <View style={{ alignSelf: 'flex-start', borderRadius: 8, paddingHorizontal: 10, paddingVertical: 4, backgroundColor: 'rgba(236,122,69,0.2)' }}>
        <HText weight="bold" size={10} color={ORANGE} style={{ letterSpacing: 1 }}>{t('customer.create.recommended')}</HText>
      </View>
      <HText font="display" weight="bold" size={24} color={Brand.white}>{t('customer.create.scanTitle')}</HText>
      <HText size={13} color="rgba(255,255,255,0.7)">{t('customer.create.scanBody')}</HText>
      <Pressable onPress={onScan} disabled={disabled} accessibilityRole="button" accessibilityState={{ disabled }} style={{ minHeight: 56, borderRadius: 20, backgroundColor: '#CA531D', alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 10, opacity: disabled ? 0.5 : 1 }}>
        <Ionicons name="scan-outline" size={20} color={Brand.white} />
        <HText weight="bold" size={16} color={Brand.white}>{t('customer.create.scanButton')}</HText>
      </Pressable>
      {notice}
    </View>
  );
}

export function ManualCard({ onPress }: { onPress: () => void }) {
  const { t } = useLanguage();
  return (
    <View style={{ borderRadius: 24, backgroundColor: Brand.white, borderWidth: 1, borderColor: Palette.border, padding: 16, flexDirection: 'row', alignItems: 'center', gap: 12 }}>
      <View style={{ width: 44, height: 44, borderRadius: 14, backgroundColor: '#F0F0EE', alignItems: 'center', justifyContent: 'center' }}>
        <Ionicons name="pencil-outline" size={20} color={Brand.graphite} />
      </View>
      <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
        <HText weight="bold" size={15} color={Brand.graphite}>{t('customer.create.manualTitle')}</HText>
        <HText size={12} color={Palette.textSecondary}>{t('customer.create.manualBody')}</HText>
      </View>
      <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={t('customer.create.manualButton')} style={{ minHeight: 40, borderRadius: 20, paddingHorizontal: 14, backgroundColor: '#F0F0EE', flexDirection: 'row', alignItems: 'center', gap: 4 }}>
        <HText weight="bold" size={13} color={Brand.graphite}>{t('customer.create.manualShort')}</HText>
        <NextChevron size={14} color={Brand.graphite} />
      </Pressable>
    </View>
  );
}
