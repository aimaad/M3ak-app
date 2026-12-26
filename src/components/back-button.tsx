import { Ionicons } from '@expo/vector-icons';
import { Pressable } from 'react-native';

import { Brand, Palette } from '@/constants/theme';
import { isRTL } from '@/i18n';
import { useLanguage } from '@/i18n/use-language';
import { safeBack } from '@/lib/navigation';

/**
 * LE bouton « retour » de toute l'application : rond blanc 44 px, flèche fine (qui se retourne en arabe).
 * Sans `onPress`, revient à l'écran précédent (ou à l'accueil si on est arrivé directement sur cet écran).
 */
export function BackButton({ onPress }: { onPress?: () => void }) {
  const { t, language } = useLanguage();
  return (
    <Pressable
      onPress={onPress ?? (() => safeBack())}
      hitSlop={8}
      accessibilityRole="button"
      accessibilityLabel={t('common.back')}
      style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: Brand.white, borderWidth: 1, borderColor: Palette.border, alignItems: 'center', justifyContent: 'center' }}
    >
      <Ionicons name={isRTL(language) ? 'chevron-forward' : 'chevron-back'} size={20} color={Brand.graphite} />
    </Pressable>
  );
}
