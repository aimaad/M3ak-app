import { Ionicons } from '@expo/vector-icons';
import { Linking, Pressable, View } from 'react-native';

import { Brand, Palette } from '@/constants/theme';
import { MONO } from '@/features/customers/list/list-ui';
import { HText, MicroLabel, formatAmount } from '@/features/dashboard/home-ui';
import { useLanguage } from '@/i18n/use-language';

const INK = '#212528';
const ORANGE = '#EC7A45';

export type UnpaidFilter = 'all' | 'en_cours' | 'terminee';

export function UnpaidHeader({ count, onBack }: { count: number; onBack: () => void }) {
  const { t } = useLanguage();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 20, paddingTop: 10, paddingBottom: 14 }}>
      <Pressable onPress={onBack} accessibilityRole="button" accessibilityLabel={t('common.back')} style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: Brand.white, borderWidth: 1, borderColor: Palette.border, alignItems: 'center', justifyContent: 'center' }}>
        <Ionicons name="chevron-back" size={20} color={Brand.graphite} />
      </Pressable>
      <View style={{ flex: 1, minWidth: 0 }}>
        <HText font="display" weight="bold" size={26} color={Brand.graphite} numberOfLines={1}>{t('accueil.home.lists.unpaid.title')}</HText>
        <HText size={13} color={Palette.textSecondary}>{t('accueil.home.lists.unpaid.subtitle', { count })}</HText>
      </View>
    </View>
  );
}

/** Bande sombre : reste total à encaisser (en orange) et répartition en cours / terminées ; chaque case filtre la liste. */
export function UnpaidBand({ total, running, done, filter, onFilter }: { total: number; running: number; done: number; filter: UnpaidFilter; onFilter: (f: UnpaidFilter) => void }) {
  const { t } = useLanguage();
  const tile = (key: UnpaidFilter, value: string, label: string, accent?: boolean, flex = 1) => {
    const on = filter === key;
    return (
      <Pressable key={key} onPress={() => onFilter(key)} accessibilityRole="button" accessibilityState={{ selected: on }} style={{ flex, minHeight: 84, padding: 14, gap: 4, backgroundColor: on ? 'rgba(255,255,255,0.1)' : 'transparent' }}>
        <HText font="display" weight="bold" size={accent ? 24 : 26} color={on || accent ? ORANGE : Brand.white} numberOfLines={1} adjustsFontSizeToFit>{value}</HText>
        <HText size={12} color="rgba(255,255,255,0.7)" style={{ flexShrink: 1 }}>{label}</HText>
      </Pressable>
    );
  };
  return (
    <View style={{ marginHorizontal: 20, borderRadius: 22, backgroundColor: INK, flexDirection: 'row', overflow: 'hidden' }}>
      {tile('all', `${formatAmount(total)} MAD`, t('accueil.home.lists.unpaid.kpiTotal'), true, 1.7)}
      {tile('en_cours', String(running), t('accueil.home.lists.unpaid.kpiRunning'))}
      {tile('terminee', String(done), t('accueil.home.lists.unpaid.kpiDone'))}
    </View>
  );
}

export function UnpaidTitleRow({ filter, count }: { filter: UnpaidFilter; count: number }) {
  const { t } = useLanguage();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 24, paddingTop: 18, paddingBottom: 10 }}>
      <MicroLabel color={Palette.textSecondary} size={11} track={0.14}>{t(`accueil.home.lists.unpaid.list.${filter}`)}</MicroLabel>
      <HText size={12} color={Palette.textSecondary}>{t('accueil.home.lists.unpaid.byAmount')}</HText>
    </View>
  );
}

export type UnpaidRowData = {
  id: string; numero: string; customer: string; vehicle: string; phone: string | null;
  balance: number; total: number | null; statut: 'en_cours' | 'terminee'; endLabel: string;
};

/** Une ligne : client, voiture, barre « déjà payé », reste à payer en gros, bouton appeler. */
export function UnpaidRow({ row, last, onPress }: { row: UnpaidRowData; last: boolean; onPress: () => void }) {
  const { t } = useLanguage();
  const paidPct = row.total && row.total > 0 ? Math.max(0, Math.min(100, Math.round(((row.total - row.balance) / row.total) * 100))) : 0;
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingRight: 12, borderBottomWidth: last ? 0 : 1, borderBottomColor: '#EEEEEC' }}>
      <Pressable onPress={onPress} accessibilityRole="button" style={{ flex: 1, minWidth: 0, padding: 16, gap: 8 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <HText weight="bold" size={15} color={Brand.graphite} numberOfLines={1} style={{ flexShrink: 1 }}>{row.customer}</HText>
          <View style={{ borderRadius: 8, paddingHorizontal: 8, paddingVertical: 2, backgroundColor: row.statut === 'en_cours' ? INK : '#F0F0EE' }}>
            <HText weight="bold" size={10} color={row.statut === 'en_cours' ? Brand.white : Brand.graphite}>{t(`locations.status.${row.statut}`)}</HText>
          </View>
        </View>
        <HText size={12} color={Palette.textSecondary} numberOfLines={1}>{`${row.vehicle} · ${row.numero}`}</HText>
        <View style={{ gap: 4 }}>
          <View style={{ height: 6, borderRadius: 3, backgroundColor: '#ECECEA', overflow: 'hidden' }}>
            <View style={{ width: `${paidPct}%`, height: 6, backgroundColor: INK }} />
          </View>
          <HText size={11} color={Palette.textSecondary}>
            {row.total != null ? t('accueil.home.lists.unpaid.paidOf', { paid: formatAmount(row.total - row.balance), total: formatAmount(row.total) }) : t('accueil.home.lists.unpaid.ends', { date: row.endLabel })}
          </HText>
        </View>
      </Pressable>
      <View style={{ alignItems: 'flex-end', gap: 8 }}>
        <View style={{ alignItems: 'flex-end' }}>
          <HText size={10} color={Palette.textSecondary}>{t('accueil.home.lists.unpaid.remainingLabel')}</HText>
          <HText font="display" weight="bold" size={19} color="#A8431A">{formatAmount(row.balance)}</HText>
          <HText size={10} color={Palette.textSecondary} style={{ fontFamily: MONO }}>MAD</HText>
        </View>
        {row.phone ? (
          <Pressable onPress={() => void Linking.openURL(`tel:${row.phone}`)} accessibilityRole="button" accessibilityLabel={t('accueil.home.lists.late.call')} style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: '#CA531D', alignItems: 'center', justifyContent: 'center' }}>
            <Ionicons name="call" size={17} color={Brand.white} />
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}
