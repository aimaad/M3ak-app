import { usePathname } from 'expo-router';
import { Pressable, useWindowDimensions, View } from 'react-native';

import { Brand } from '@/constants/theme';
import { HText } from '@/features/dashboard/home-ui';
import { useLanguage } from '@/i18n/use-language';

import { showLanguageHandle } from './language-handle-logic';

/**
 * Languette de langue, posée au bord de l'écran sur chaque page : un toucher bascule français ↔ arabe. Elle tient dans la marge
 * de 24 px des pages (elle ne recouvre pas le contenu) et se range du côté de la fin (à gauche en arabe).
 */
export function LanguageHandle() {
  const pathname = usePathname();
  const { language, changeLanguage, t } = useLanguage();
  const { height } = useWindowDimensions();
  if (!showLanguageHandle(pathname)) return null;

  const rtl = language === 'ar';
  const part = (label: string, active: boolean) => (
    <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: active ? Brand.orangeLight : 'transparent' }}>
      <HText weight="semibold" size={10} color={active ? Brand.white : '#B4BABC'} style={{ includeFontPadding: false }}>
        {label}
      </HText>
    </View>
  );

  return (
    <Pressable
      onPress={() => void changeLanguage(rtl ? 'fr' : 'ar')}
      accessibilityRole="button"
      accessibilityLabel={t('common.changeLanguage')}
      hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
      style={{ position: 'absolute', end: 0, top: height * 0.36, width: 22, height: 54 }}
    >
      <View style={{ flex: 1, overflow: 'hidden', borderTopStartRadius: 11, borderBottomStartRadius: 11, backgroundColor: 'rgba(32,37,39,0.86)', borderWidth: 1, borderEndWidth: 0, borderColor: 'rgba(255,255,255,0.14)' }}>
        {part('FR', !rtl)}
        {part('ع', rtl)}
      </View>
    </Pressable>
  );
}
