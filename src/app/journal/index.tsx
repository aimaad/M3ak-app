import * as Sharing from 'expo-sharing';
import { Redirect } from 'expo-router';
import { useState } from 'react';
import { Ionicons } from '@expo/vector-icons';
import { ActivityIndicator, Pressable, ScrollView, View } from 'react-native';

import { Avatar } from '@/components/avatar';
import { Brand, Palette } from '@/constants/theme';
import { Field } from '@/features/customers/form/form-ui';
import { HText } from '@/features/dashboard/home-ui';
import { BlackButton } from '@/features/profile/profile-ui';
import { SettingsPage } from '@/features/profile/settings-ui';
import { getInitials } from '@/lib/initials';
import { useAgencyMembers, useMyAgency } from '@/features/agency/hooks';
import { listAuditEntriesForExport } from '@/features/audit/api';
import { generateAuditPdf, printAuditInBrowser } from '@/features/audit/audit-pdf';
import { canPrintInBrowser } from '@/lib/print-html';
import { actorLabel, describeAuditEntry } from '@/features/audit/describe';
import { toAuditQuery, useActivitySummary, useAuditPage, AUDIT_PAGE_SIZE } from '@/features/audit/hooks';
import { AUDIT_CATEGORIES, AUDIT_GRANULARITIES, auditRangeLabel, isAuditRangeValid, type AuditCategory, type AuditFilters, type AuditGranularity } from '@/features/audit/types';
import { useLanguage } from '@/i18n/use-language';

function formatDateTime(iso: string, locale: string): string {
  return new Date(iso).toLocaleString(locale, { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
}

/** Rangée de pastilles de choix unique, qui défile si elle est trop longue ; la pastille choisie est noire. */
function PillRow<K extends string>({ options, value, onChange, label }: { options: K[]; value: K; onChange: (k: K) => void; label: (k: K) => string }) {
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingHorizontal: 20 }}>
      {options.map((o) => {
        const on = o === value;
        return (
          <Pressable key={o} onPress={() => onChange(o)} accessibilityRole="radio" accessibilityState={{ selected: on }} style={{ minHeight: 40, borderRadius: 20, paddingHorizontal: 16, justifyContent: 'center', backgroundColor: on ? '#212528' : Brand.white, borderWidth: 1, borderColor: on ? '#212528' : Palette.border }}>
            <HText weight="bold" size={13} color={on ? Brand.white : Brand.graphite}>{label(o)}</HText>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

function Title({ children }: { children: string }) {
  return <HText weight="bold" size={12} color="#6B7478" style={{ paddingHorizontal: 20 }}>{children}</HText>;
}

/** Traçabilité : réservée au propriétaire (écran ET base de données). Filtres, synthèse par personne, export PDF. */
export default function JournalScreen() {
  const { t, language } = useLanguage();
  const isRtl = language === 'ar';
  const locale = language === 'ar' ? 'ar' : 'fr-FR';
  const agencyQuery = useMyAgency();
  const agencyId = agencyQuery.data?.agencyId;
  const membersQuery = useAgencyMembers(agencyId);

  const [filters, setFiltersState] = useState<AuditFilters>({ granularity: 'month', offset: 0, customFrom: '', customTo: '', actorId: null, category: null });
  const [page, setPage] = useState(0);
  const setFilters = (update: (f: AuditFilters) => AuditFilters) => {
    setPage(0);
    setFiltersState(update);
  };
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState<string | null>(null);

  const isOwner = agencyQuery.data?.role === 'owner';
  const entriesQuery = useAuditPage(isOwner ? agencyId : undefined, filters, page);
  const summaryQuery = useActivitySummary(isOwner ? agencyId : undefined, filters);

  if (agencyQuery.data && !isOwner) {
    return <Redirect href="/entreprise" />;
  }

  const entries = entriesQuery.data?.entries ?? [];
  const total = entriesQuery.data?.total ?? 0;
  const pageCount = Math.max(1, Math.ceil(total / AUDIT_PAGE_SIZE));
  const people = (membersQuery.data ?? []).filter((m) => m.userId);
  const nameOf = (userId: string) => people.find((m) => m.userId === userId)?.nomComplet?.trim() || t('journal.unknownActor');

  const rangeLabel = auditRangeLabel(filters, locale) ?? t(filters.granularity === 'custom' ? 'journal.period.custom' : 'journal.period.allLabel');
  const filterLabels = [
    rangeLabel,
    filters.actorId ? nameOf(filters.actorId) : t('journal.filters.allEmployees'),
    filters.category ? t(`journal.categories.${filters.category}`) : t('journal.filters.allCategories'),
  ];

  async function handleExport() {
    if (!agencyId || !agencyQuery.data || !isAuditRangeValid(filters)) return;
    setExporting(true);
    setExportError(null);
    try {
      const { entries: all, truncated } = await listAuditEntriesForExport(toAuditQuery(agencyId, filters));
      const auditInput = {
        agencyName: agencyQuery.data.agencyName,
        entries: all,
        truncated,
        filterLabels,
        generatedBy: agencyQuery.data.memberName ?? t('journal.unknownActor'),
        generatedAt: new Date(),
        language: (language === 'ar' ? 'ar' : 'fr') as 'ar' | 'fr',
        t,
      };
      if (canPrintInBrowser) {
        await printAuditInBrowser(auditInput);
        return;
      }
      const uri = await generateAuditPdf(auditInput);
      if (await Sharing.isAvailableAsync()) {
        await Sharing.shareAsync(uri, { mimeType: 'application/pdf', UTI: 'com.adobe.pdf', dialogTitle: t('journal.pdf.share') });
      }
    } catch {
      setExportError(t('journal.exportError'));
    } finally {
      setExporting(false);
    }
  }

  const round = { width: 40, height: 40, borderRadius: 20, backgroundColor: '#F0F0EE', alignItems: 'center' as const, justifyContent: 'center' as const };
  const summary = summaryQuery.data ?? [];
  const totalActions = summary.reduce((n, row) => n + row.total, 0);
  const card = { borderRadius: 24, backgroundColor: Brand.white, borderWidth: 1, borderColor: Palette.border, overflow: 'hidden' as const };

  return (
    <SettingsPage title={t('journal.title')}>
      {agencyQuery.isLoading || entriesQuery.isLoading ? (
        <View className="flex-1 items-center justify-center">
          <ActivityIndicator color={Palette.primary} />
        </View>
      ) : (
        <ScrollView contentContainerStyle={{ gap: 18, paddingBottom: 48 }} keyboardShouldPersistTaps="handled">
          <View style={{ marginHorizontal: 20, borderRadius: 22, backgroundColor: '#212528', flexDirection: 'row' }}>
            <View style={{ flex: 1, padding: 16, gap: 4 }}>
              <HText font="display" weight="bold" size={26} color={Brand.white}>{totalActions}</HText>
              <HText size={12} color="rgba(255,255,255,0.7)">{t('journal.kpiActions')}</HText>
            </View>
            <View style={{ flex: 1, padding: 16, gap: 4 }}>
              <HText font="display" weight="bold" size={26} color="#EC7A45">{summary.length}</HText>
              <HText size={12} color="rgba(255,255,255,0.7)">{t('journal.filters.employee')}</HText>
            </View>
          </View>

          <View style={{ gap: 10 }}>
            <Title>{t('journal.period.label')}</Title>
            <PillRow<AuditGranularity> options={AUDIT_GRANULARITIES} value={filters.granularity} label={(g) => t(`journal.period.${g}`)} onChange={(granularity) => setFilters((f) => ({ ...f, granularity, offset: 0 }))} />
            {filters.granularity === 'custom' ? (
              <View style={{ flexDirection: 'row', gap: 10, paddingHorizontal: 20 }}>
                <Field flex label={t('journal.period.from')} placeholder={t('journal.period.datePlaceholder')} value={filters.customFrom} onChangeText={(customFrom) => setFilters((f) => ({ ...f, customFrom }))} keyboardType="numbers-and-punctuation" mono />
                <Field flex label={t('journal.period.to')} placeholder={t('journal.period.datePlaceholder')} value={filters.customTo} onChangeText={(customTo) => setFilters((f) => ({ ...f, customTo }))} keyboardType="numbers-and-punctuation" mono />
              </View>
            ) : null}
            {filters.granularity === 'custom' && !isAuditRangeValid(filters) ? (
              <HText size={12} color={Palette.textSecondary} style={{ paddingHorizontal: 20 }}>{t('journal.period.customHelp')}</HText>
            ) : null}
            {filters.granularity !== 'all' && filters.granularity !== 'custom' ? (
              <View style={{ ...card, marginHorizontal: 20, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', padding: 6 }}>
                <Pressable accessibilityRole="button" accessibilityLabel={t('journal.period.previous')} onPress={() => setFilters((f) => ({ ...f, offset: f.offset - 1 }))} style={round}>
                  <Ionicons name={isRtl ? 'chevron-forward' : 'chevron-back'} size={18} color={Brand.graphite} />
                </Pressable>
                <HText weight="bold" size={14} color={Brand.graphite}>{rangeLabel}</HText>
                <Pressable accessibilityRole="button" accessibilityLabel={t('journal.period.next')} disabled={filters.offset >= 0} onPress={() => setFilters((f) => ({ ...f, offset: Math.min(0, f.offset + 1) }))} style={[round, filters.offset >= 0 ? { opacity: 0.4 } : null]}>
                  <Ionicons name={isRtl ? 'chevron-back' : 'chevron-forward'} size={18} color={Brand.graphite} />
                </Pressable>
              </View>
            ) : null}
          </View>

          <View style={{ gap: 10 }}>
            <Title>{t('journal.summary.title')}</Title>
            {summaryQuery.isLoading ? (
              <ActivityIndicator color={Palette.primary} />
            ) : summary.length === 0 ? (
              <HText size={13} color={Palette.textSecondary} style={{ paddingHorizontal: 20 }}>{t('journal.summary.none')}</HText>
            ) : (
              <View style={{ ...card, marginHorizontal: 20 }}>
                {summary.map((row, i) => {
                  const name = row.actorName || t('journal.unknownActor');
                  return (
                    <View key={`${row.actorId ?? 'unknown'}-${i}`} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, borderBottomWidth: i === summary.length - 1 ? 0 : 1, borderBottomColor: '#EEEEEC' }}>
                      <Avatar path={null} size={42} initials={getInitials(name)} />
                      <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                        <HText weight="bold" size={14} color={Brand.graphite} numberOfLines={1}>{name}</HText>
                        <HText size={12} color={Palette.textSecondary} numberOfLines={1}>
                          {[row.actorRole ? t(`equipe.roles.${row.actorRole}`) : null, row.lastAt ? formatDateTime(row.lastAt, locale) : null].filter(Boolean).join(' · ')}
                        </HText>
                      </View>
                      <View style={{ borderRadius: 10, paddingHorizontal: 10, paddingVertical: 4, backgroundColor: '#FFF3EB' }}>
                        <HText weight="bold" size={12} color="#A8431A">{t('journal.summary.actions', { count: row.total })}</HText>
                      </View>
                    </View>
                  );
                })}
              </View>
            )}
          </View>

          <View style={{ gap: 12 }}>
            <Title>{t('journal.history')}</Title>
            <View style={{ paddingHorizontal: 20, gap: 8 }}>
              <BlackButton label={exporting ? t('journal.exporting') : t('journal.export')} icon="document-text-outline" onPress={handleExport} disabled={exporting || !isAuditRangeValid(filters)} loading={exporting} />
              {exportError ? <HText size={13} color="#A8431A">{exportError}</HText> : null}
            </View>
            <View style={{ gap: 8 }}>
              <HText weight="bold" size={12} color={Brand.graphite} style={{ paddingHorizontal: 20 }}>{t('journal.filters.employee')}</HText>
              <PillRow<string> options={['all', ...people.map((m) => m.userId)]} value={filters.actorId ?? 'all'} label={(id) => (id === 'all' ? t('journal.filters.allEmployees') : nameOf(id))} onChange={(id) => setFilters((f) => ({ ...f, actorId: id === 'all' ? null : id }))} />
            </View>
            <View style={{ gap: 8 }}>
              <HText weight="bold" size={12} color={Brand.graphite} style={{ paddingHorizontal: 20 }}>{t('journal.filters.category')}</HText>
              <PillRow<AuditCategory | 'all'> options={['all', ...AUDIT_CATEGORIES]} value={filters.category ?? 'all'} label={(c) => (c === 'all' ? t('journal.filters.allCategories') : t(`journal.categories.${c}`))} onChange={(c) => setFilters((f) => ({ ...f, category: c === 'all' ? null : c }))} />
            </View>

            {entries.length === 0 ? (
              <HText size={14} color={Palette.textSecondary} style={{ textAlign: 'center', paddingVertical: 24 }}>
                {entriesQuery.isError ? t('journal.loadError') : t('journal.empty')}
              </HText>
            ) : (
              <View style={{ ...card, marginHorizontal: 20 }}>
                {entries.map((item, i) => (
                  <View key={item.id} style={{ paddingHorizontal: 14, paddingVertical: 12, gap: 3, borderBottomWidth: i === entries.length - 1 ? 0 : 1, borderBottomColor: '#EEEEEC' }}>
                    <HText size={14} color={Brand.graphite}>{describeAuditEntry(item, t)}</HText>
                    <HText size={11} color={Palette.textSecondary}>{`${actorLabel(item, t)} · ${formatDateTime(item.createdAt, locale)}`}</HText>
                  </View>
                ))}
              </View>
            )}

            {total > AUDIT_PAGE_SIZE ? (
              <View style={{ ...card, marginHorizontal: 20, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', padding: 6 }}>
                <Pressable accessibilityRole="button" accessibilityLabel={t('journal.period.previous')} disabled={page <= 0} onPress={() => setPage((p) => Math.max(0, p - 1))} style={[round, page <= 0 ? { opacity: 0.4 } : null]}>
                  <Ionicons name={isRtl ? 'chevron-forward' : 'chevron-back'} size={18} color={Brand.graphite} />
                </Pressable>
                <HText weight="bold" size={14} color={Brand.graphite}>{t('journal.pageOf', { page: page + 1, count: pageCount })}</HText>
                <Pressable accessibilityRole="button" accessibilityLabel={t('journal.period.next')} disabled={page >= pageCount - 1} onPress={() => setPage((p) => Math.min(pageCount - 1, p + 1))} style={[round, page >= pageCount - 1 ? { opacity: 0.4 } : null]}>
                  <Ionicons name={isRtl ? 'chevron-back' : 'chevron-forward'} size={18} color={Brand.graphite} />
                </Pressable>
              </View>
            ) : null}
          </View>
        </ScrollView>
      )}
    </SettingsPage>
  );
}
