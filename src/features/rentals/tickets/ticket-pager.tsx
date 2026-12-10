import { Ionicons } from '@expo/vector-icons';
import { Pressable, View } from 'react-native';

import { Palette } from '@/constants/theme';
import { HText } from '@/features/dashboard/home-ui';
import { useLanguage } from '@/i18n/use-language';

import { pageNumbers, rangeOf } from './model';

/** Pagination du serveur : flèches, numéros de page, et « Locations 11 à 20 sur 48 ». */
export function TicketPager({ page, pageCount, total, onChange }: { page: number; pageCount: number; total: number; onChange: (p: number) => void }) {
  const { t, language } = useLanguage();
  if (total === 0) return null;
  const { from, to } = rangeOf(page, total);
  const rtl = language === 'ar';
  const box = { minWidth: 44, height: 44, borderRadius: 12, alignItems: 'center' as const, justifyContent: 'center' as const, borderWidth: 1, borderColor: Palette.border };
  return (
    <View style={{ alignItems: 'center', gap: 10, paddingTop: 8 }} accessibilityLabel={t('locations.tickets.pagination')}>
      {pageCount > 1 ? (
        <View style={{ flexDirection: 'row', gap: 6, alignItems: 'center' }}>
          <Pressable disabled={page <= 1} onPress={() => onChange(page - 1)} accessibilityRole="button" accessibilityLabel={t('locations.tickets.prev')} style={[box, page <= 1 && { opacity: 0.4 }]}>
            <Ionicons name={rtl ? 'chevron-forward' : 'chevron-back'} size={18} color={Palette.textPrimary} />
          </Pressable>
          {pageNumbers(page, pageCount).map((n, i) =>
            n === '…' ? (
              <HText key={`gap-${i}`} color={Palette.textSecondary} accessibilityLabel={t('locations.tickets.hiddenPages')}>…</HText>
            ) : (
              <Pressable key={n} onPress={() => onChange(n)} accessibilityRole="button" accessibilityLabel={t('locations.tickets.page', { n })} accessibilityState={{ selected: n === page }} style={[box, n === page && { backgroundColor: Palette.textPrimary, borderColor: Palette.textPrimary }]}>
                <HText weight="semibold" color={n === page ? '#FFFFFF' : Palette.textPrimary}>{String(n)}</HText>
              </Pressable>
            ),
          )}
          <Pressable disabled={page >= pageCount} onPress={() => onChange(page + 1)} accessibilityRole="button" accessibilityLabel={t('locations.tickets.next')} style={[box, page >= pageCount && { opacity: 0.4 }]}>
            <Ionicons name={rtl ? 'chevron-back' : 'chevron-forward'} size={18} color={Palette.textPrimary} />
          </Pressable>
        </View>
      ) : null}
      <HText size={12} color={Palette.textSecondary}>{t('locations.tickets.range', { from, to, total })}</HText>
    </View>
  );
}
