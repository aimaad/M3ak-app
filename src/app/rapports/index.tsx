import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ThemedView } from '@/components/themed-view';
import { useMyAgency } from '@/features/agency/hooks';
import { AiInsightsSection } from '@/features/dashboard/ai-insights-section';
import { useAiInsights, useDashboardMetrics } from '@/features/dashboard/hooks';
import { formatAmount } from '@/features/dashboard/home-ui';
import { DASHBOARD_PERIODS, type DashboardPeriod } from '@/features/dashboard/kpis';
import { canSeeMoney, canUseAiInsights } from '@/features/dashboard/role-layout';
import { usePersistedPeriod } from '@/features/dashboard/use-persisted-period';
import { useOcrSettings } from '@/features/ocr/hooks';
import { ContractsExportCard } from '@/features/reports/contracts-export-card';
import { BlockTitle, HeroNumber, PeriodPills, ReportsHeader, Segmented, StatList, VehicleBars } from '@/features/reports/reports-ui';
import { useLanguage } from '@/i18n/use-language';
import { safeBack } from '@/lib/navigation';

type TabKey = 'finances' | 'activity' | 'ai';

const PERIOD_KEY: Record<DashboardPeriod, 'today' | 'days7' | 'days30'> = { today: 'today', '7d': 'days7', '30d': 'days30' };
const mad = (value: number) => `${formatAmount(value)} MAD`;

/**
 * Rapports, en trois rubriques simples : Argent (propriétaire), Activité, Analyse IA (propriétaire et responsable).
 * Les chiffres « du jour » (départs, retours, retards, priorités, entretien) restent sur l'accueil : ils ne sont pas répétés ici.
 */
export default function RapportsScreen() {
  const { t, language } = useLanguage();
  const role = useMyAgency().data?.role;
  const money = canSeeMoney(role);
  const tabs: TabKey[] = [...(money ? (['finances'] as const) : []), 'activity', ...(canUseAiInsights(role) ? (['ai'] as const) : [])];
  const { tab: tabParam } = useLocalSearchParams<{ tab?: string }>();
  // Ouvert depuis l'accueil (ex. bloc d'occupation) : on arrive directement sur l'onglet demandé s'il existe.
  const [selected, setSelected] = useState<TabKey>(() => tabs.find((key) => key === tabParam) ?? tabs[0]);
  const tab = tabs.includes(selected) ? selected : tabs[0];
  const [period, setPeriod] = usePersistedPeriod();
  const { metrics, insightsMetrics, isComplete } = useDashboardMetrics(period);
  const { agencyId, insightsAvailability } = useOcrSettings();
  const insights = useAiInsights({
    enabled: insightsAvailability === 'active' && isComplete && tab === 'ai',
    agencyId,
    role,
    language: language === 'ar' ? 'ar' : 'fr',
    metrics: insightsMetrics,
  });

  const pk = PERIOD_KEY[period];
  const { revenue, activity, outstanding } = metrics;
  const change = revenue.changePct === null ? t('accueil.period.noPrevious') : `${revenue.changePct > 0 ? '+' : ''}${revenue.changePct} % ${t(`accueil.period.compare.${pk}`)}`;

  return (
    <ThemedView className="flex-1" style={{ backgroundColor: '#F2F2F0' }}>
      <SafeAreaView className="w-full flex-1" edges={['top', 'left', 'right']}>
        <ReportsHeader onBack={() => safeBack()} />
        <ScrollView contentContainerStyle={{ gap: 16, paddingBottom: 48 }}>
          {tabs.length > 1 ? <Segmented label={t('rapports.tabsLabel')} value={tab} onChange={setSelected} items={tabs.map((key) => ({ key, label: t(`rapports.tabs.${key}`) }))} /> : null}
          {tab !== 'ai' ? <PeriodPills value={period} onChange={setPeriod} items={DASHBOARD_PERIODS.map((key) => ({ key, label: t(`accueil.period.tabs.${PERIOD_KEY[key]}`) }))} /> : null}

          {tab === 'finances' ? (
            <>
              <HeroNumber label={t(`accueil.period.revenue.${pk}`)} value={formatAmount(revenue.current)} unit="MAD" note={change} />
              <StatList rows={[
                { icon: 'wallet-outline', label: t('accueil.financial.outstanding'), hint: t('accueil.financial.outstandingHint', { count: outstanding.count }), value: mad(outstanding.total), accent: outstanding.total > 0, onPress: () => router.push('/accueil/impayes') },
                { icon: 'construct-outline', label: t('accueil.financial.maintenanceCost'), value: mad(metrics.maintenance.costInPeriod) },
                { icon: 'stats-chart-outline', label: t('accueil.financial.profit30d'), hint: t('accueil.financial.profitHint'), value: mad(metrics.profit) },
                { icon: 'basket-outline', label: t('accueil.financial.averageBasket'), value: activity.averageBasket === null ? '—' : mad(activity.averageBasket) },
              ]} />
              <BlockTitle>{t('accueil.performance.top')}</BlockTitle>
              <VehicleBars
                empty={t('accueil.performance.noData')}
                lines={metrics.topVehicles.map((v) => ({ id: v.vehicleId, label: v.label, pct: v.occupancyPct, right: mad(v.revenue) }))}
              />
              <View style={{ paddingHorizontal: 20 }}><ContractsExportCard /></View>
            </>
          ) : null}

          {tab === 'activity' ? (
            <>
              <StatList rows={[
                { icon: 'play-circle-outline', label: t('accueil.operations.activeRentals'), value: String(activity.active), onPress: () => router.push('/locations') },
                { icon: 'pie-chart-outline', label: t('accueil.fleet.occupancyMonth'), hint: t('accueil.fleet.occupancyHint'), value: `${metrics.occupancyPct} %` },
                { icon: 'time-outline', label: t('accueil.operations.averageDuration'), value: activity.averageDurationDays === null ? '—' : t('accueil.operations.days', { count: activity.averageDurationDays }) },
                { icon: 'person-add-outline', label: t('accueil.operations.newCustomers'), value: String(metrics.newCustomers) },
                { icon: 'close-circle-outline', label: t('accueil.financial.cancellationRate'), hint: t('accueil.period.cancelledHint', { count: activity.cancelled }), value: `${activity.cancellationRatePct} %`, accent: activity.cancellationRatePct >= 20 },
              ]} />
              <BlockTitle>{t('rapports.underused')}</BlockTitle>
              <VehicleBars empty={t('accueil.performance.noneUnderused')} lines={metrics.underused.map((v) => ({ id: v.vehicleId, label: v.label, pct: v.occupancyPct }))} />
            </>
          ) : null}

          {tab === 'ai' ? (
            <View style={{ paddingHorizontal: 20 }}>
              <AiInsightsSection availability={insightsAvailability} isLoading={insights.isFetching} error={insights.error} data={insights.data} onRefresh={insights.refresh} metrics={insightsMetrics} showMoney={money} />
            </View>
          ) : null}
        </ScrollView>
      </SafeAreaView>
    </ThemedView>
  );
}
