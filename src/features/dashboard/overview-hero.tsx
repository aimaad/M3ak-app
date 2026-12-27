import { Pressable, View } from 'react-native';

import { Brand } from '@/constants/theme';
import { useLanguage } from '@/i18n/use-language';

import { HText } from './home-ui';
import { BigStat, Ring } from './insights-visuals';
import type { DashboardMetrics } from './kpis';

/** Bloc sombre « d'un coup d'œil » : anneau du taux d'occupation et 4 chiffres clés (en location, disponibles, en retard, entretien en retard). */
export function OverviewHero({ metrics, periodLabel, onPress }: { metrics: DashboardMetrics; /** Période sur laquelle l'occupation est calculée (ex. « 7 jours », « Ce mois »). */ periodLabel: string; onPress?: () => void }) {
  const { t } = useLanguage();
  const { activity, maintenance } = metrics;
  const content = (
    <>
      <Ring pct={metrics.occupancyPct}>
        <HText font="display" weight="bold" size={26} color={Brand.white}>{`${metrics.occupancyPct}%`}</HText>
        <HText size={10} color="rgba(255,255,255,0.7)">{t('accueil.ai.kpi.occupancy')}</HText>
        <HText weight="bold" size={10} color="#EC7A45" numberOfLines={1}>{periodLabel}</HText>
      </Ring>
      <View style={{ flex: 1, gap: 16 }}>
        <View style={{ flexDirection: 'row', gap: 12 }}>
          <BigStat value={String(activity.active)} label={t('accueil.ai.kpi.rented')} />
          <BigStat value={`${metrics.availableNow}/${metrics.fleetTotal}`} label={t('accueil.ai.kpi.available')} />
        </View>
        <View style={{ flexDirection: 'row', gap: 12 }}>
          <BigStat value={String(activity.lateReturns)} label={t('accueil.ai.kpi.late')} accent={activity.lateReturns > 0} />
          <BigStat value={String(maintenance.overdue)} label={t('accueil.ai.kpi.maintenance')} accent={maintenance.overdue > 0} />
        </View>
      </View>
    </>
  );
  const style = { marginHorizontal: 20, borderRadius: 28, backgroundColor: '#212528', padding: 20, flexDirection: 'row', alignItems: 'center', gap: 18 } as const;
  return onPress ? (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={`${t('accueil.ai.kpi.occupancy')} · ${periodLabel}`} style={style}>{content}</Pressable>
  ) : (
    <View style={style}>{content}</View>
  );
}
