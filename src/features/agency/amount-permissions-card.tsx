import { useQueryClient } from '@tanstack/react-query';
import { Alert, Switch, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Brand } from '@/constants/theme';
import { useLanguage } from '@/i18n/use-language';
import { setAmountPermissions } from '@/features/rentals/departure-api';
import { useDeparturePolicy } from '@/features/rentals/hooks';

type Who = 'manager' | 'employee';

/**
 * Réglages › Équipe › Montants (propriétaire seulement) : qui voit et qui modifie les montants.
 * Deux lignes (responsables, employés), deux interrupteurs chacune ; « Modifier » est grisé tant que « Voir » est désactivé.
 * Le serveur applique la règle (can_see_amounts / can_edit_amounts) : cet écran ne fait que la régler.
 */
export function AmountPermissionsCard({ agencyId }: { agencyId: string }) {
  const { t } = useLanguage();
  const queryClient = useQueryClient();
  const policy = useDeparturePolicy(agencyId).data;

  const rows: { who: Who; label: string; see: boolean; edit: boolean }[] = [
    { who: 'manager', label: t('equipe.amounts.managers'), see: policy?.managersCanSeeAmounts ?? true, edit: policy?.managersCanEditAmounts ?? true },
    { who: 'employee', label: t('equipe.amounts.employees'), see: policy?.employeesCanSeeAmounts ?? false, edit: policy?.employeesCanEditAmounts ?? false },
  ];

  async function change(who: Who, see: boolean, edit: boolean) {
    try {
      await setAmountPermissions(agencyId, who, see, edit);
      await queryClient.invalidateQueries({ queryKey: ['departure-policy', agencyId] });
    } catch {
      Alert.alert(t('common.appName'), t('equipe.amounts.error'));
    }
  }

  return (
    <View className="gap-3 rounded-2xl border border-border bg-card p-4">
      <View className="gap-1">
        <ThemedText type="smallBold">{t('equipe.amounts.title')}</ThemedText>
        <ThemedText type="small" themeColor="textSecondary">{t('equipe.amounts.hint')}</ThemedText>
      </View>
      {rows.map((row) => (
        <View key={row.who} className="gap-2 border-t border-border pt-3">
          <ThemedText type="smallBold">{row.label}</ThemedText>
          <View className="flex-row items-center justify-between gap-3">
            <ThemedText type="small" className="flex-1">{t('equipe.amounts.see')}</ThemedText>
            <Switch
              value={row.see}
              onValueChange={(next) => void change(row.who, next, next ? row.edit : false)}
              trackColor={{ true: Brand.orange, false: '#C9CDCE' }}
              accessibilityLabel={`${row.label} · ${t('equipe.amounts.see')}`}
            />
          </View>
          <View className="flex-row items-center justify-between gap-3" style={row.see ? undefined : { opacity: 0.45 }}>
            <View className="flex-1">
              <ThemedText type="small">{t('equipe.amounts.edit')}</ThemedText>
              {row.see ? null : <ThemedText type="small" themeColor="textSecondary">{t('equipe.amounts.editNeedsSee')}</ThemedText>}
            </View>
            <Switch
              value={row.see && row.edit}
              disabled={!row.see}
              onValueChange={(next) => void change(row.who, row.see, next)}
              trackColor={{ true: Brand.orange, false: '#C9CDCE' }}
              accessibilityLabel={`${row.label} · ${t('equipe.amounts.edit')}`}
            />
          </View>
        </View>
      ))}
    </View>
  );
}
