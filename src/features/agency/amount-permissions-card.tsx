import { useQueryClient } from '@tanstack/react-query';
import { Alert, Switch, View } from 'react-native';

import { Brand } from '@/constants/theme';
import { HText } from '@/features/dashboard/home-ui';
import { useLanguage } from '@/i18n/use-language';
import { setAmountPermissions } from '@/features/rentals/departure-api';
import { useDeparturePolicy } from '@/features/rentals/hooks';
import { Card, Section } from '@/features/profile/profile-ui';

type Who = 'manager' | 'employee';
const TRACK = { true: '#CA531D', false: '#D9D9D6' };

/**
 * Équipe › Montants (propriétaire seulement) : qui voit et qui modifie les montants.
 * Un tableau court : une ligne par rôle, deux interrupteurs (Voir, Modifier) ; « Modifier » est grisé tant que « Voir » est éteint.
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
    <Section title={t('equipe.amounts.title')}>
      <Card gap={4}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <View style={{ flex: 1 }} />
          <HText weight="bold" size={11} color="#6B7478" style={{ width: 70, textAlign: 'center' }}>{t('equipe.amounts.seeShort')}</HText>
          <HText weight="bold" size={11} color="#6B7478" style={{ width: 70, textAlign: 'center' }}>{t('equipe.amounts.editShort')}</HText>
        </View>
        {rows.map((row) => (
          <View key={row.who} style={{ flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 52 }}>
            <HText weight="bold" size={14} color={Brand.graphite} style={{ flex: 1 }}>{row.label}</HText>
            <View style={{ width: 70, alignItems: 'center' }}>
              <Switch value={row.see} onValueChange={(next) => void change(row.who, next, next ? row.edit : false)} trackColor={TRACK} thumbColor="#FFFFFF" accessibilityLabel={`${row.label} · ${t('equipe.amounts.see')}`} />
            </View>
            <View style={{ width: 70, alignItems: 'center', opacity: row.see ? 1 : 0.4 }}>
              <Switch value={row.see && row.edit} disabled={!row.see} onValueChange={(next) => void change(row.who, row.see, next)} trackColor={TRACK} thumbColor="#FFFFFF" accessibilityLabel={`${row.label} · ${t('equipe.amounts.edit')}`} />
            </View>
          </View>
        ))}
      </Card>
    </Section>
  );
}
