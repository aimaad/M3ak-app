import { Ionicons } from '@expo/vector-icons';
import { Pressable, View } from 'react-native';

import { Brand } from '@/constants/theme';
import { HText } from '@/features/dashboard/home-ui';
import { useLanguage } from '@/i18n/use-language';

const ROUND = { width: 44, height: 44, borderRadius: 22, backgroundColor: '#F0F0EE', alignItems: 'center', justifyContent: 'center' } as const;

/** Barre de pagination : flèche précédente, « Page X sur N », flèche suivante. Rien ne s'affiche s'il n'y a qu'une page. */
export function Pager({ page, pageCount, onChange }: { page: number; pageCount: number; onChange: (page: number) => void }) {
  const { t, language } = useLanguage();
  const isRtl = language === 'ar';
  if (pageCount <= 1) return null;
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 4 }}>
      <Pressable accessibilityRole="button" accessibilityLabel={t('locations.calendar.list.prev')} disabled={page <= 1} onPress={() => onChange(page - 1)} style={[ROUND, page <= 1 ? { opacity: 0.4 } : null]}>
        <Ionicons name={isRtl ? 'chevron-forward' : 'chevron-back'} size={18} color={Brand.graphite} />
      </Pressable>
      <HText weight="bold" size={14} color={Brand.graphite}>{t('locations.calendar.list.pageOf', { page, count: pageCount })}</HText>
      <Pressable accessibilityRole="button" accessibilityLabel={t('locations.calendar.list.next')} disabled={page >= pageCount} onPress={() => onChange(page + 1)} style={[ROUND, page >= pageCount ? { opacity: 0.4 } : null]}>
        <Ionicons name={isRtl ? 'chevron-back' : 'chevron-forward'} size={18} color={Brand.graphite} />
      </Pressable>
    </View>
  );
}
