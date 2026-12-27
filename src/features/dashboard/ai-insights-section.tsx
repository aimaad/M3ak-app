import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, Pressable, View } from 'react-native';

import { Brand, Palette } from '@/constants/theme';
import type { InsightsAvailability } from '@/features/ocr/availability';
import { VehicleBars } from '@/features/reports/reports-ui';
import { useLanguage } from '@/i18n/use-language';

import { HText, formatAmount } from './home-ui';
import type { AiInsights, InsightRecommendation } from './insights';
import { insightsErrorMessageKey } from './insights-api';
import { BigStat, MiniBars, Ring } from './insights-visuals';
import type { DashboardMetrics } from './kpis';

const INK = '#212528';
const ORANGE = '#EC7A45';
const DEEP = '#A8431A';

const PRIORITY_COLOR: Record<InsightRecommendation['priority'], string> = { high: DEEP, medium: ORANGE, low: '#C9C9C6' };
const AREA_ICON: Record<InsightRecommendation['area'], keyof typeof Ionicons.glyphMap> = {
  revenue: 'cash-outline',
  fleet: 'car-sport-outline',
  maintenance: 'construct-outline',
  operations: 'swap-horizontal-outline',
  customers: 'people-outline',
};
const TREND_ICON = { up: 'trending-up', down: 'trending-down', flat: 'remove' } as const;

const whiteCard = { marginHorizontal: 20, borderRadius: 24, backgroundColor: Brand.white, borderWidth: 1, borderColor: Palette.border, overflow: 'hidden' as const };

function UnavailableCard({ availability }: { availability: InsightsAvailability }) {
  const { t } = useLanguage();
  const messageKey =
    availability === 'owner_can_enable' ? 'accueil.ai.unavailable.ownerCanEnable' : availability === 'ask_owner' ? 'accueil.ai.unavailable.askOwner' : 'accueil.ai.unavailable.noKey';
  return (
    <View style={{ ...whiteCard, padding: 18, gap: 12, alignItems: 'center' }}>
      <Ionicons name="sparkles-outline" size={26} color={Palette.textSecondary} />
      <HText size={13} color={Palette.textSecondary} style={{ textAlign: 'center' }}>{t(messageKey)}</HText>
      {availability === 'owner_can_enable' ? (
        <Pressable onPress={() => router.push('/entreprise')} accessibilityRole="button" style={{ minHeight: 46, borderRadius: 23, backgroundColor: INK, paddingHorizontal: 20, justifyContent: 'center' }}>
          <HText weight="bold" size={14} color={Brand.white}>{t('accueil.ai.openSettings')}</HText>
        </Pressable>
      ) : null}
    </View>
  );
}

/** Chiffres réels de l'agence, en schémas : anneau d'occupation, chiffres clés, encaissements, véhicules. Aucun texte généré par l'IA. */
function Overview({ metrics, showMoney }: { metrics: DashboardMetrics; showMoney: boolean }) {
  const { t } = useLanguage();
  const { activity, maintenance } = metrics;
  const perVehicle = [...metrics.performance].sort((a, b) => b.occupancyPct - a.occupancyPct).slice(0, 5);
  const trend = metrics.revenueTrend.map((p) => p.total);
  return (
    <>
      <View style={{ marginHorizontal: 20, borderRadius: 28, backgroundColor: INK, padding: 20, flexDirection: 'row', alignItems: 'center', gap: 18 }}>
        <Ring pct={metrics.occupancyPct}>
          <HText font="display" weight="bold" size={26} color={Brand.white}>{`${metrics.occupancyPct}%`}</HText>
          <HText size={10} color="rgba(255,255,255,0.7)">{t('accueil.ai.kpi.occupancy')}</HText>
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
      </View>

      {showMoney ? (
        <View style={{ ...whiteCard, padding: 18, gap: 14 }}>
          <View style={{ flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: 10 }}>
            <View>
              <HText size={12} color={Palette.textSecondary}>{t('accueil.ai.kpi.revenue')}</HText>
              <HText font="display" weight="bold" size={26} color={Brand.graphite}>{`${formatAmount(metrics.revenue.current)} MAD`}</HText>
            </View>
            {metrics.revenue.changePct !== null ? (
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, borderRadius: 12, paddingHorizontal: 10, paddingVertical: 5, backgroundColor: metrics.revenue.changePct >= 0 ? '#F0F0EE' : '#FFF3EB' }}>
                <Ionicons name={metrics.revenue.changePct >= 0 ? 'trending-up' : 'trending-down'} size={15} color={metrics.revenue.changePct >= 0 ? Brand.graphite : DEEP} />
                <HText weight="bold" size={12} color={metrics.revenue.changePct >= 0 ? Brand.graphite : DEEP}>{`${metrics.revenue.changePct > 0 ? '+' : ''}${metrics.revenue.changePct}%`}</HText>
              </View>
            ) : null}
          </View>
          <MiniBars values={trend} />
        </View>
      ) : null}

      {perVehicle.length > 0 ? (
        <View style={{ gap: 10 }}>
          <HText weight="bold" size={12} color="#6B7478" style={{ paddingHorizontal: 22 }}>{t('accueil.ai.perVehicle')}</HText>
          <VehicleBars empty="" lines={perVehicle.map((v) => ({ id: v.vehicleId, label: v.label, pct: v.occupancyPct }))} />
        </View>
      ) : null}
    </>
  );
}

/**
 * Rapports › Analyse IA, en schémas : les chiffres réels de l'agence (anneau, barres) puis le verdict de l'IA en tuiles et en
 * recommandations par priorité. Si l'IA n'est pas disponible, les schémas restent affichés et une carte dit pourquoi.
 */
export function AiInsightsSection({
  availability,
  isLoading,
  error,
  data,
  onRefresh,
  metrics,
  showMoney,
}: {
  availability: InsightsAvailability;
  isLoading: boolean;
  error: unknown;
  data: { insights: AiInsights; at: number } | undefined;
  onRefresh: () => boolean;
  metrics: DashboardMetrics;
  showMoney: boolean;
}) {
  const { t, language } = useLanguage();
  const [cooldownHint, setCooldownHint] = useState(false);
  const [open, setOpen] = useState<string | null>(null);

  if (availability === 'role_not_allowed') return null;
  const insights = data?.insights;
  const time = data ? new Date(data.at).toLocaleString(language === 'ar' ? 'ar' : 'fr-FR', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }) : null;

  return (
    <View style={{ gap: 18 }}>
      <Overview metrics={metrics} showMoney={showMoney} />

      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 22 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <Ionicons name="sparkles" size={18} color="#CA531D" />
          <HText font="display" weight="bold" size={19} color={Brand.graphite}>{t('accueil.ai.title')}</HText>
        </View>
        {availability === 'active' ? (
          <Pressable accessibilityRole="button" accessibilityLabel={t('accueil.ai.refresh')} disabled={isLoading} onPress={() => setCooldownHint(!onRefresh())} style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: '#F0F0EE', alignItems: 'center', justifyContent: 'center', opacity: isLoading ? 0.5 : 1 }}>
            <Ionicons name="refresh" size={18} color={Brand.graphite} />
          </Pressable>
        ) : null}
      </View>
      {cooldownHint ? <HText size={12} color={Palette.textSecondary} style={{ paddingHorizontal: 22 }}>{t('accueil.ai.cooldown')}</HText> : null}

      {availability === 'loading' ? (
        <ActivityIndicator color={Palette.primary} />
      ) : availability !== 'active' ? (
        <UnavailableCard availability={availability} />
      ) : isLoading && !insights ? (
        <View style={{ ...whiteCard, padding: 18, flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <ActivityIndicator color={Palette.primary} />
          <HText size={13} color={Palette.textSecondary}>{t('accueil.ai.loading')}</HText>
        </View>
      ) : error ? (
        <View style={{ ...whiteCard, padding: 16 }}>
          <HText size={13} color={DEEP}>{t(insightsErrorMessageKey(error))}</HText>
        </View>
      ) : insights ? (
        <>
          {insights.summary ? (
            <View style={{ marginHorizontal: 20, borderRadius: 22, backgroundColor: '#FFF3EB', padding: 16, gap: 6 }}>
              <HText weight="bold" size={14} color={DEEP} numberOfLines={5}>{insights.summary}</HText>
              {time ? <HText size={11} color={DEEP}>{t('accueil.ai.analysedAt', { time })}</HText> : null}
            </View>
          ) : null}

          {insights.indicators.length > 0 ? (
            <View style={{ marginHorizontal: 20, flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
              {insights.indicators.map((indicator) => {
                const on = open === `i-${indicator.label}`;
                const trendColor = indicator.trend === 'down' ? DEEP : Brand.graphite;
                return (
                  <Pressable key={indicator.label} onPress={() => setOpen(on ? null : `i-${indicator.label}`)} accessibilityRole="button" style={{ width: '48%', flexGrow: 1, borderRadius: 22, backgroundColor: Brand.white, borderWidth: 1, borderColor: on ? '#CA531D' : Palette.border, padding: 14, gap: 6 }}>
                    <HText size={12} color={Palette.textSecondary} numberOfLines={2}>{indicator.label}</HText>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                      <HText font="display" weight="bold" size={22} color={Brand.graphite} numberOfLines={1} adjustsFontSizeToFit style={{ flexShrink: 1 }}>{indicator.value}</HText>
                      <Ionicons name={TREND_ICON[indicator.trend]} size={18} color={trendColor} />
                    </View>
                    {on && indicator.explanation ? <HText size={12} color={Palette.textSecondary}>{indicator.explanation}</HText> : null}
                  </Pressable>
                );
              })}
            </View>
          ) : null}

          {insights.recommendations.length > 0 ? (
            <View style={whiteCard}>
              {insights.recommendations.map((recommendation, i) => {
                const key = `r-${recommendation.title}`;
                const on = open === key;
                return (
                  <Pressable key={key} onPress={() => setOpen(on ? null : key)} accessibilityRole="button" style={{ flexDirection: 'row', borderBottomWidth: i === insights.recommendations.length - 1 ? 0 : 1, borderBottomColor: '#EEEEEC' }}>
                    <View style={{ width: 5, backgroundColor: PRIORITY_COLOR[recommendation.priority] }} />
                    <View style={{ flex: 1, padding: 14, gap: 8 }}>
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
                        <View style={{ width: 38, height: 38, borderRadius: 19, backgroundColor: '#F0F0EE', alignItems: 'center', justifyContent: 'center' }}>
                          <Ionicons name={AREA_ICON[recommendation.area]} size={18} color={Brand.graphite} />
                        </View>
                        <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                          <HText weight="bold" size={14} color={Brand.graphite} numberOfLines={on ? undefined : 2}>{recommendation.title}</HText>
                          <HText size={11} color={Palette.textSecondary}>{`${t(`accueil.ai.area.${recommendation.area}`)} · ${t(`accueil.ai.priority.${recommendation.priority}`)}`}</HText>
                        </View>
                        <Ionicons name={on ? 'chevron-up' : 'chevron-down'} size={16} color={Palette.textSecondary} />
                      </View>
                      {on ? <HText size={13} color={Palette.textSecondary}>{recommendation.detail}</HText> : null}
                    </View>
                  </Pressable>
                );
              })}
            </View>
          ) : null}

          <HText size={11} color={Palette.textSecondary} style={{ paddingHorizontal: 22 }}>{t('accueil.ai.disclaimer')}</HText>
        </>
      ) : null}
    </View>
  );
}
