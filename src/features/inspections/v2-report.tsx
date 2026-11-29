// Rapport d'une inspection v2 (analyse IA décidée par l'employé), en lecture seule : le résultat en un coup d'œil, puis chaque dommage avec sa photo entourée.
// Au retour, « nouveau » = confirmé par l'employé et sans correspondance avec un dommage déjà connu de la voiture. La preuve avant / après s'ouvre d'un geste.
import { Ionicons } from '@expo/vector-icons';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Card } from '@/components/card';
import { ScreenHeader } from '@/components/screen-header';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Brand, Palette } from '@/constants/theme';
import { ProofSheet } from '@/features/return/proof-sheet';
import { useLanguage } from '@/i18n/use-language';

import { findingLine } from './damage-text';
import { FindingPhoto } from './finding-photo';
import { listFindings, type FindingV2, type InspectionSummary } from './v2-api';

/** Range les constats : nouveaux (confirmés, sans correspondance), déjà connus (confirmés), à vérifier (pas encore décidés), écartés. */
export function groupFindings(findings: readonly FindingV2[]) {
  return {
    fresh: findings.filter((f) => f.decision === 'confirme' && f.matchesDamageId === null),
    known: findings.filter((f) => f.decision === 'confirme' && f.matchesDamageId !== null),
    toVerify: findings.filter((f) => f.decision === 'propose'),
    discarded: findings.filter((f) => f.decision === 'ecarte'),
  };
}

function Chip({ label, color, soft }: { label: string; color: string; soft: string }) {
  return (
    <View style={{ backgroundColor: soft, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4 }}>
      <ThemedText type="small" style={{ color, fontSize: 11, fontWeight: '700' }}>{label}</ThemedText>
    </View>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <View className="min-w-[30%] flex-1 gap-0.5 rounded-2xl bg-background px-3 py-2">
      <ThemedText type="small" themeColor="textSecondary" style={{ fontSize: 11 }}>{label}</ThemedText>
      <ThemedText type="smallBold">{value}</ThemedText>
    </View>
  );
}

export function InspectionV2Report({ inspectionId, type, summary, departInspectionId }: { inspectionId: string; type: 'depart' | 'retour'; summary: InspectionSummary; departInspectionId: string | null }) {
  const { t } = useLanguage();
  const query = useQuery({ queryKey: ['v2-report-findings', inspectionId], queryFn: () => listFindings(inspectionId) });
  const [proof, setProof] = useState<{ title: string; findingId: string } | null>(null);
  const groups = groupFindings(query.data ?? []);
  const isReturn = type === 'retour';
  // Au départ, tout dommage confirmé est « déjà présent » : c'est l'état de référence.
  const headline = isReturn ? groups.fresh : [...groups.fresh, ...groups.known];
  const clean = summary.cleanlinessInterior === 'propre' || summary.cleanlinessInterior === 'sale' || summary.cleanlinessInterior === 'tres_sale' ? t(`retour.levels.${summary.cleanlinessInterior}`) : '—';

  function section(title: string, items: FindingV2[], tag: { label: string; color: string; soft: string } | null, withProof: boolean) {
    if (items.length === 0) return null;
    return (
      <View className="gap-2">
        <ThemedText type="smallBold">{`${title} (${items.length})`}</ThemedText>
        {items.map((finding) => (
          <Card key={finding.id} className="gap-3">
            <View className="flex-row items-start justify-between gap-2">
              <ThemedText type="smallBold" style={{ flex: 1 }}>{findingLine(finding, t)}</ThemedText>
              {tag ? <Chip {...tag} /> : null}
            </View>
            {finding.photoId ? <FindingPhoto photoId={finding.photoId} bbox={finding.bbox} /> : null}
            <View className="flex-row flex-wrap items-center gap-2">
              {finding.manual ? <Chip label={t('inspectionReportV2.manual')} color={Palette.textSecondary} soft={Palette.card} /> : <ThemedText type="small" themeColor="textSecondary">{t('inspectionReportV2.confidence', { value: Math.round(finding.confidence * 100) })}</ThemedText>}
            </View>
            {withProof && isReturn ? (
              <Pressable onPress={() => setProof({ title: findingLine(finding, t), findingId: finding.id })} accessibilityRole="button" hitSlop={8} className="flex-row items-center gap-2">
                <Ionicons name="git-compare-outline" size={18} color={Palette.primary} />
                <ThemedText type="small" themeColor="primary">{t('inspectionReportV2.proof')}</ThemedText>
              </Pressable>
            ) : null}
          </Card>
        ))}
      </View>
    );
  }

  return (
    <ThemedView className="flex-1">
      <SafeAreaView className="w-full flex-1" edges={['top', 'left', 'right']}>
        <ScreenHeader title={t(`inspection.analysis.title.${type}`)} showBack />
        <ScrollView contentContainerClassName="gap-4 px-6 pb-12">
          {query.isPending ? <ActivityIndicator color={Palette.primary} /> : (
            <>
              <View className="gap-3 rounded-3xl p-5" style={{ backgroundColor: headline.length === 0 ? Palette.successSoft : Palette.warningSoft }}>
                <View className="flex-row items-center gap-3">
                  <View style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: headline.length === 0 ? Palette.success : Brand.orange, alignItems: 'center', justifyContent: 'center' }}>
                    <Ionicons name={headline.length === 0 ? 'checkmark' : 'alert'} size={26} color="#fff" />
                  </View>
                  <View style={{ flex: 1 }}>
                    <ThemedText type="subtitle" style={{ color: headline.length === 0 ? Palette.success : Palette.warning }}>
                      {headline.length === 0 ? t(isReturn ? 'inspectionReportV2.noneNew' : 'inspectionReportV2.noneDepart') : t(isReturn ? 'inspectionReportV2.someNew' : 'inspectionReportV2.someDepart', { count: headline.length })}
                    </ThemedText>
                    <ThemedText type="small" themeColor="textSecondary">{t(isReturn ? 'inspectionReportV2.noteReturn' : 'inspectionReportV2.noteDepart')}</ThemedText>
                  </View>
                </View>
                <View className="flex-row flex-wrap gap-2">
                  <Stat label={t('inspectionReportV2.km')} value={summary.kilometrage != null ? `${summary.kilometrage.toLocaleString('fr-FR')} km` : '—'} />
                  <Stat label={t('inspectionReportV2.fuel')} value={summary.fuelEighths != null ? `${summary.fuelEighths}/8` : '—'} />
                  <Stat label={t('inspectionReportV2.clean')} value={clean} />
                </View>
              </View>

              {isReturn ? section(t('inspectionReportV2.sectionNew'), groups.fresh, { label: t('inspectionReportV2.tagNew'), color: Palette.error, soft: Palette.errorSoft }, true) : section(t('inspectionReportV2.sectionDepart'), [...groups.fresh, ...groups.known], null, false)}
              {isReturn ? section(t('inspectionReportV2.sectionKnown'), groups.known, { label: t('inspectionReportV2.tagKnown'), color: Palette.textSecondary, soft: Palette.card }, false) : null}
              {section(t('inspectionReportV2.sectionToVerify'), groups.toVerify, { label: t('inspectionReportV2.tagToVerify'), color: Palette.warning, soft: Palette.warningSoft }, false)}
              {section(t('inspectionReportV2.sectionDiscarded'), groups.discarded, null, false)}
              {(query.data?.length ?? 0) === 0 ? <ThemedText type="small" themeColor="textSecondary">{t('inspectionReportV2.empty')}</ThemedText> : null}
            </>
          )}
        </ScrollView>
      </SafeAreaView>
      {proof ? <ProofSheet title={proof.title} findingId={proof.findingId} departInspectionId={departInspectionId} onClose={() => setProof(null)} /> : null}
    </ThemedView>
  );
}
