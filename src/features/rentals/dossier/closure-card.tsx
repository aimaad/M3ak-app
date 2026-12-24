import { Ionicons } from '@expo/vector-icons';
import { Pressable, View } from 'react-native';

import { Brand, Palette } from '@/constants/theme';
import { HText, MicroLabel } from '@/features/dashboard/home-ui';
import { useLanguage } from '@/i18n/use-language';

import { closureDone, closureTarget, type ClosureItem } from './closure';

/** « À clôturer » : ce qu'il reste à régler, et un seul bouton pour y aller (retenue et caution, ou encaissement). */
export function ClosureCard({ items, onValidate, canAct }: { items: ClosureItem[]; onValidate: (target: 'retenue' | 'paiement' | 'cloture') => void; canAct: boolean }) {
  const { t } = useLanguage();
  const target = closureTarget(items);
  return (
    <View style={{ borderRadius: 24, backgroundColor: Palette.card, borderWidth: 1.5, borderColor: Brand.orange, padding: 16, gap: 12 }}>
      <MicroLabel color="#B5481A" size={11} track={0.14}>{t('locations.dossier.close.title')}</MicroLabel>
      <HText size={13} color={Palette.textSecondary}>{closureDone(items) ? t('locations.dossier.close.allDone') : t('locations.dossier.close.intro')}</HText>
      <View style={{ gap: 8 }}>
        {items.map((item) => (
          <View key={item.key} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 32 }}>
            <Ionicons name={item.done ? 'checkmark-circle' : 'ellipse-outline'} size={22} color={item.done ? Palette.success : Brand.orange} />
            <HText weight={item.done ? 'regular' : 'bold'} size={14} color={item.done ? Palette.textSecondary : Palette.textPrimary} style={{ flex: 1, flexShrink: 1 }}>{t(`locations.dossier.close.items.${item.key}`)}</HText>
          </View>
        ))}
      </View>
      {canAct ? (
        <Pressable onPress={() => onValidate(target)} accessibilityRole="button" style={{ minHeight: 54, borderRadius: 18, backgroundColor: Brand.orange, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 16, paddingVertical: 10 }}>
          <HText weight="bold" size={15} color={Brand.white} style={{ textAlign: 'center' }}>{t(target === 'retenue' ? 'locations.dossier.close.cta' : target === 'paiement' ? 'locations.dossier.close.ctaPay' : closureDone(items) ? 'locations.dossier.close.ctaConfirm' : 'locations.dossier.close.cta')}</HText>
        </Pressable>
      ) : (
        <HText size={12} color={Palette.textSecondary}>{t('locations.dossier.close.managerOnly')}</HText>
      )}
    </View>
  );
}
