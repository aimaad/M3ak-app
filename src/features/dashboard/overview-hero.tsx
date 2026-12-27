import { router } from 'expo-router';
import { Pressable, View } from 'react-native';

import { Brand, Palette } from '@/constants/theme';
import { useLanguage } from '@/i18n/use-language';

import { ArrowLink, HText, MicroLabel } from './home-ui';
import { BigStat, Ring } from './insights-visuals';
import type { DashboardMetrics } from './kpis';

/** Répartition du parc AUJOURD'HUI (même calcul que le bloc Disponibilités) : libres + en location + à inspecter = total. */
export type ParcBreakdown = { free: number; rented: number; toInspect: number; total: number };

type Stat = { value: string; label: string; accent?: boolean };

/**
 * Bloc sombre « d'un coup d'œil » : anneau du taux d'occupation et chiffres clés. Avec `parc` (accueil), les chiffres sont ceux du
 * parc : disponibles, en location, à inspecter (leur somme donne le total des véhicules), puis retards et entretiens en retard.
 * Sans `parc` (Rapports), ce sont les chiffres de la période : en location, disponibles, en retard, entretien en retard.
 */
export function OverviewHero({ metrics, periodLabel, parc, onPress }: { metrics: DashboardMetrics; /** Période sur laquelle l'occupation est calculée (ex. « 7 jours », « Ce mois »). */ periodLabel: string; parc?: ParcBreakdown; onPress?: () => void }) {
  const { t } = useLanguage();
  const { activity, maintenance } = metrics;
  const late: Stat = { value: String(activity.lateReturns), label: t('accueil.ai.kpi.late'), accent: activity.lateReturns > 0 };
  const overdue: Stat = { value: String(maintenance.overdue), label: t('accueil.ai.kpi.maintenance'), accent: maintenance.overdue > 0 };
  const stats: Stat[] = parc
    ? [
        { value: `${parc.free}/${parc.total}`, label: t('accueil.home.parc.available') },
        { value: String(parc.rented), label: t('accueil.home.parc.rented') },
        { value: String(parc.toInspect), label: t('accueil.home.parc.toInspect') },
        late,
        overdue,
      ]
    : [{ value: String(activity.active), label: t('accueil.ai.kpi.rented') }, { value: `${metrics.availableNow}/${metrics.fleetTotal}`, label: t('accueil.ai.kpi.available') }, late, overdue];

  const content = (
    <>
      <Ring pct={metrics.occupancyPct}>
        <HText font="display" weight="bold" size={26} color={Brand.white}>{`${metrics.occupancyPct}%`}</HText>
        <HText size={10} color="rgba(255,255,255,0.7)">{t('accueil.ai.kpi.occupancy')}</HText>
        <HText weight="bold" size={10} color="#EC7A45" numberOfLines={1}>{periodLabel}</HText>
      </Ring>
      <View style={{ flex: 1, flexDirection: 'row', flexWrap: 'wrap', rowGap: 14, columnGap: 12 }}>
        {stats.map((stat) => (
          <View key={stat.label} style={{ width: '46%' }}>
            <BigStat value={stat.value} label={stat.label} accent={stat.accent} />
          </View>
        ))}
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

/** « Parc » de l'accueil : titre, nombre de véhicules et « Voir → », puis le bloc sombre qui ouvre Ma flotte. */
export function ParcOverview({ metrics, parc, periodLabel }: { metrics: DashboardMetrics; parc: ParcBreakdown; periodLabel: string }) {
  const { t } = useLanguage();
  return (
    <View style={{ gap: 14 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 20 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, flexShrink: 1 }}>
          <MicroLabel size={11} track={0.16}>{t('accueil.home.parc.title')}</MicroLabel>
          <HText size={12} color={Palette.textSecondary} numberOfLines={1}>{t('accueil.home.parc.count', { count: parc.total })}</HText>
        </View>
        <ArrowLink label={t('accueil.home.parc.see')} onPress={() => router.push('/flotte')} />
      </View>
      <OverviewHero metrics={metrics} periodLabel={periodLabel} parc={parc} onPress={() => router.push('/flotte')} />
    </View>
  );
}
