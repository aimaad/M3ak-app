import { Ionicons } from '@expo/vector-icons';
import * as Sharing from 'expo-sharing';
import { Redirect } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, Modal, Pressable, ScrollView, View } from 'react-native';

import { Avatar } from '@/components/avatar';
import { Brand, Palette } from '@/constants/theme';
import { useAgencyMembers, useMyAgency } from '@/features/agency/hooks';
import { listAuditEntriesForExport } from '@/features/audit/api';
import { generateAuditPdf, printAuditInBrowser } from '@/features/audit/audit-pdf';
import { actorLabel, describeAuditEntry } from '@/features/audit/describe';
import { AUDIT_PAGE_SIZE, toAuditQuery, useActivitySummary, useAuditPage } from '@/features/audit/hooks';
import { AUDIT_CATEGORIES, AUDIT_GRANULARITIES, auditRangeLabel, isAuditRangeValid, type AuditCategory, type AuditFilters, type AuditGranularity } from '@/features/audit/types';
import { Field } from '@/features/customers/form/form-ui';
import { HText } from '@/features/dashboard/home-ui';
import { SettingsPage } from '@/features/profile/settings-ui';
import { useLanguage } from '@/i18n/use-language';
import { getInitials } from '@/lib/initials';
import { canPrintInBrowser } from '@/lib/print-html';

const INK = '#212528';
const ORANGE = '#CA531D';
const SOFT = '#F4F4F2';

const CATEGORY_ICONS: Record<AuditCategory | 'other', keyof typeof Ionicons.glyphMap> = {
  rental: 'key-outline',
  payment: 'cash-outline',
  customer: 'person-outline',
  vehicle: 'car-sport-outline',
  contract: 'document-text-outline',
  deposit: 'wallet-outline',
  maintenance: 'construct-outline',
  inspection: 'camera-outline',
  team: 'people-outline',
  settings: 'settings-outline',
  other: 'ellipse-outline',
};

function formatDateTime(iso: string, locale: string): string {
  return new Date(iso).toLocaleString(locale, { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' });
}

type Option = { key: string; label: string; hint?: string };

/** Menu déroulant d'un filtre : libellé en petit, valeur choisie, flèche ; orange quand un filtre est actif. */
function FilterSelect({ label, value, active, onPress }: { label: string; value: string; active: boolean; onPress: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${label} : ${value}`}
      style={{ flex: 1, minHeight: 58, borderRadius: 18, backgroundColor: active ? '#FFF3EB' : Brand.white, borderWidth: 1.5, borderColor: active ? ORANGE : Palette.border, paddingHorizontal: 14, paddingVertical: 8, flexDirection: 'row', alignItems: 'center', gap: 8 }}
    >
      <View style={{ flex: 1, minWidth: 0 }}>
        <HText size={11} color={Palette.textSecondary}>{label}</HText>
        <HText weight="bold" size={14} color={active ? '#A8431A' : Brand.graphite} numberOfLines={1}>{value}</HText>
      </View>
      <Ionicons name="chevron-down" size={16} color={active ? '#A8431A' : Palette.textSecondary} />
    </Pressable>
  );
}

/** Fenêtre du bas : choix d'un filtre ; le choix actuel est marqué d'un rond orange. */
function PickSheet({ visible, title, options, selected, onPick, onClose }: { visible: boolean; title: string; options: Option[]; selected: string; onPick: (key: string) => void; onClose: () => void }) {
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable style={{ flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,0.35)' }} onPress={onClose} accessibilityLabel={title}>
        <Pressable onPress={() => undefined} style={{ maxHeight: '75%', backgroundColor: Brand.white, borderTopLeftRadius: 28, borderTopRightRadius: 28, paddingTop: 20, paddingHorizontal: 20, paddingBottom: 28 }}>
          <HText font="display" weight="bold" size={18} color={Brand.graphite} style={{ marginBottom: 8 }}>{title}</HText>
          <ScrollView>
            {options.map((o, i) => {
              const on = o.key === selected;
              return (
                <Pressable key={o.key} onPress={() => onPick(o.key)} accessibilityRole="radio" accessibilityState={{ selected: on }} style={{ minHeight: 56, flexDirection: 'row', alignItems: 'center', gap: 12, borderBottomWidth: i === options.length - 1 ? 0 : 1, borderBottomColor: '#EEEEEC' }}>
                  <View style={{ width: 22, height: 22, borderRadius: 11, borderWidth: 2, borderColor: on ? ORANGE : '#C9C9C6', alignItems: 'center', justifyContent: 'center' }}>
                    {on ? <View style={{ width: 11, height: 11, borderRadius: 6, backgroundColor: ORANGE }} /> : null}
                  </View>
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <HText weight="bold" size={15} color={Brand.graphite}>{o.label}</HText>
                    {o.hint ? <HText size={12} color={Palette.textSecondary}>{o.hint}</HText> : null}
                  </View>
                </Pressable>
              );
            })}
          </ScrollView>
        </Pressable>
      </Pressable>
    </Modal>
  );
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
  const [sheet, setSheet] = useState<'actor' | 'category' | null>(null);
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
  // Un membre sans nom est désigné par son rôle ; deux noms identiques sont numérotés pour rester distincts.
  const baseNames = people.map((m) => m.nomComplet?.trim() || t(`equipe.roles.${m.role}`));
  const personOptions: Option[] = people.map((m, i) => {
    const same = baseNames.filter((n) => n === baseNames[i]).length > 1;
    const rank = baseNames.slice(0, i + 1).filter((n) => n === baseNames[i]).length;
    return { key: m.userId, label: same ? `${baseNames[i]} (${rank})` : baseNames[i], hint: t(`equipe.roles.${m.role}`) };
  });
  const nameOf = (userId: string) => personOptions.find((o) => o.key === userId)?.label ?? t('journal.unknownActor');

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

  const summary = summaryQuery.data ?? [];
  const totalActions = summary.reduce((n, row) => n + row.total, 0);
  const round = { width: 38, height: 38, borderRadius: 19, backgroundColor: 'rgba(255,255,255,0.12)', alignItems: 'center' as const, justifyContent: 'center' as const };
  const roundLight = { width: 40, height: 40, borderRadius: 20, backgroundColor: '#F0F0EE', alignItems: 'center' as const, justifyContent: 'center' as const };
  const card = { borderRadius: 26, backgroundColor: Brand.white, borderWidth: 1, borderColor: Palette.border, overflow: 'hidden' as const };
  const filtersActive = !!filters.actorId || !!filters.category;
  const actorOptions: Option[] = [{ key: 'all', label: t('journal.filters.allEmployees') }, ...personOptions];
  const categoryOptions: Option[] = [{ key: 'all', label: t('journal.filters.allCategories') }, ...AUDIT_CATEGORIES.map((c) => ({ key: c, label: t(`journal.categories.${c}`) }))];
  const summaryName = (row: { actorId: string | null; actorName: string }) => row.actorName || (row.actorId ? nameOf(row.actorId) : t('journal.system'));

  return (
    <SettingsPage title={t('journal.title')}>
      {agencyQuery.isLoading || entriesQuery.isLoading ? (
        <View className="flex-1 items-center justify-center">
          <ActivityIndicator color={Palette.primary} />
        </View>
      ) : (
        <ScrollView contentContainerStyle={{ gap: 20, paddingBottom: 56 }} keyboardShouldPersistTaps="handled">
          {/* 1. Période : carte sombre avec le total */}
          <View style={{ marginHorizontal: 20, borderRadius: 28, backgroundColor: INK, padding: 20, gap: 16 }}>
            <View style={{ flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between' }}>
              <View>
                <HText font="display" weight="bold" size={40} color={Brand.white}>{totalActions}</HText>
                <HText size={13} color="rgba(255,255,255,0.7)">{t('journal.kpiActions')}</HText>
              </View>
              <View style={{ alignItems: 'flex-end' }}>
                <HText font="display" weight="bold" size={22} color="#EC7A45">{summary.length}</HText>
                <HText size={12} color="rgba(255,255,255,0.7)">{t('journal.filters.employee')}</HText>
              </View>
            </View>

            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
              {AUDIT_GRANULARITIES.map((g: AuditGranularity) => {
                const on = g === filters.granularity;
                return (
                  <Pressable key={g} onPress={() => setFilters((f) => ({ ...f, granularity: g, offset: 0 }))} accessibilityRole="radio" accessibilityState={{ selected: on }} style={{ minHeight: 38, borderRadius: 19, paddingHorizontal: 14, justifyContent: 'center', backgroundColor: on ? '#EC7A45' : 'rgba(255,255,255,0.12)' }}>
                    <HText weight="bold" size={13} color={on ? INK : Brand.white}>{t(`journal.period.${g}`)}</HText>
                  </Pressable>
                );
              })}
            </ScrollView>

            {filters.granularity !== 'all' && filters.granularity !== 'custom' ? (
              <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
                <Pressable accessibilityRole="button" accessibilityLabel={t('journal.period.previous')} onPress={() => setFilters((f) => ({ ...f, offset: f.offset - 1 }))} style={round}>
                  <Ionicons name={isRtl ? 'chevron-forward' : 'chevron-back'} size={18} color={Brand.white} />
                </Pressable>
                <HText weight="bold" size={15} color={Brand.white}>{rangeLabel}</HText>
                <Pressable accessibilityRole="button" accessibilityLabel={t('journal.period.next')} disabled={filters.offset >= 0} onPress={() => setFilters((f) => ({ ...f, offset: Math.min(0, f.offset + 1) }))} style={[round, filters.offset >= 0 ? { opacity: 0.35 } : null]}>
                  <Ionicons name={isRtl ? 'chevron-back' : 'chevron-forward'} size={18} color={Brand.white} />
                </Pressable>
              </View>
            ) : null}
            {filters.granularity === 'custom' ? (
              <View style={{ gap: 8 }}>
                <View style={{ flexDirection: 'row', gap: 10 }}>
                  <Field flex label={t('journal.period.from')} placeholder={t('journal.period.datePlaceholder')} value={filters.customFrom} onChangeText={(customFrom) => setFilters((f) => ({ ...f, customFrom }))} keyboardType="numbers-and-punctuation" mono />
                  <Field flex label={t('journal.period.to')} placeholder={t('journal.period.datePlaceholder')} value={filters.customTo} onChangeText={(customTo) => setFilters((f) => ({ ...f, customTo }))} keyboardType="numbers-and-punctuation" mono />
                </View>
                {!isAuditRangeValid(filters) ? <HText size={12} color="rgba(255,255,255,0.7)">{t('journal.period.customHelp')}</HText> : null}
              </View>
            ) : null}
          </View>

          {/* 2. Activité par personne : toucher une personne filtre l'historique */}
          <View style={{ gap: 10 }}>
            <HText weight="bold" size={12} color="#6B7478" style={{ paddingHorizontal: 22 }}>{t('journal.summary.title')}</HText>
            {summaryQuery.isLoading ? (
              <ActivityIndicator color={Palette.primary} />
            ) : summary.length === 0 ? (
              <HText size={13} color={Palette.textSecondary} style={{ paddingHorizontal: 22 }}>{t('journal.summary.none')}</HText>
            ) : (
              <View style={{ ...card, marginHorizontal: 20 }}>
                {summary.map((row, i) => {
                  const name = summaryName(row);
                  const selected = !!row.actorId && filters.actorId === row.actorId;
                  return (
                    <Pressable
                      key={`${row.actorId ?? 'system'}-${i}`}
                      disabled={!row.actorId}
                      onPress={() => setFilters((f) => ({ ...f, actorId: selected ? null : row.actorId }))}
                      accessibilityRole="button"
                      accessibilityState={{ selected }}
                      style={{ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, backgroundColor: selected ? '#FFF3EB' : Brand.white, borderBottomWidth: i === summary.length - 1 ? 0 : 1, borderBottomColor: '#EEEEEC' }}
                    >
                      {row.actorId ? (
                        <Avatar path={null} size={42} initials={getInitials(name)} />
                      ) : (
                        <View style={{ width: 42, height: 42, borderRadius: 21, backgroundColor: '#F0F0EE', alignItems: 'center', justifyContent: 'center' }}>
                          <Ionicons name="hardware-chip-outline" size={20} color={Brand.graphite} />
                        </View>
                      )}
                      <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                        <HText weight="bold" size={14} color={Brand.graphite} numberOfLines={1}>{name}</HText>
                        <HText size={12} color={Palette.textSecondary} numberOfLines={1}>
                          {[row.actorRole ? t(`equipe.roles.${row.actorRole}`) : null, row.lastAt ? formatDateTime(row.lastAt, locale) : null].filter(Boolean).join(' · ')}
                        </HText>
                      </View>
                      <View style={{ borderRadius: 10, paddingHorizontal: 10, paddingVertical: 4, backgroundColor: selected ? ORANGE : '#FFF3EB' }}>
                        <HText weight="bold" size={12} color={selected ? Brand.white : '#A8431A'}>{t('journal.summary.actions', { count: row.total })}</HText>
                      </View>
                    </Pressable>
                  );
                })}
              </View>
            )}
          </View>

          {/* 3. Historique : export, filtres, liste, pagination */}
          <View style={{ ...card, marginHorizontal: 20 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, padding: 16 }}>
              <View style={{ flex: 1, minWidth: 0 }}>
                <HText font="display" weight="bold" size={18} color={Brand.graphite}>{t('journal.history')}</HText>
                <HText size={12} color={Palette.textSecondary}>{t('journal.summary.actions', { count: total })}</HText>
              </View>
              <Pressable onPress={handleExport} disabled={exporting || !isAuditRangeValid(filters)} accessibilityRole="button" style={{ minHeight: 46, borderRadius: 23, backgroundColor: INK, paddingHorizontal: 16, flexDirection: 'row', alignItems: 'center', gap: 8, opacity: exporting || !isAuditRangeValid(filters) ? 0.5 : 1 }}>
                {exporting ? <ActivityIndicator color="#EC7A45" /> : <Ionicons name="document-text-outline" size={18} color="#EC7A45" />}
                <HText weight="bold" size={13} color={Brand.white}>{exporting ? t('journal.exporting') : t('journal.export')}</HText>
              </Pressable>
            </View>
            {exportError ? <HText size={13} color="#A8431A" style={{ paddingHorizontal: 16, paddingBottom: 10 }}>{exportError}</HText> : null}

            <View style={{ backgroundColor: SOFT, padding: 14, gap: 10, borderTopWidth: 1, borderBottomWidth: 1, borderColor: '#EEEEEC' }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <Ionicons name="options-outline" size={16} color={Brand.graphite} />
                <HText weight="bold" size={12} color={Brand.graphite} style={{ flex: 1 }}>{t('journal.filters.title')}</HText>
                {filtersActive ? (
                  <Pressable onPress={() => setFilters((f) => ({ ...f, actorId: null, category: null }))} accessibilityRole="button" hitSlop={8}>
                    <HText weight="bold" size={12} color="#A8431A">{t('journal.filters.reset')}</HText>
                  </Pressable>
                ) : null}
              </View>
              <View style={{ flexDirection: 'row', gap: 10 }}>
                <FilterSelect label={t('journal.filters.employee')} value={filters.actorId ? nameOf(filters.actorId) : t('journal.filters.allEmployees')} active={!!filters.actorId} onPress={() => setSheet('actor')} />
                <FilterSelect label={t('journal.filters.category')} value={filters.category ? t(`journal.categories.${filters.category}`) : t('journal.filters.allCategories')} active={!!filters.category} onPress={() => setSheet('category')} />
              </View>
            </View>

            {entries.length === 0 ? (
              <View style={{ alignItems: 'center', gap: 8, padding: 28 }}>
                <Ionicons name="reader-outline" size={26} color={Palette.textSecondary} />
                <HText size={14} color={Palette.textSecondary} style={{ textAlign: 'center' }}>{entriesQuery.isError ? t('journal.loadError') : t('journal.empty')}</HText>
              </View>
            ) : (
              entries.map((item, i) => (
                <View key={item.id} style={{ flexDirection: 'row', gap: 12, padding: 14, borderBottomWidth: i === entries.length - 1 ? 0 : 1, borderBottomColor: '#EEEEEC' }}>
                  <View style={{ width: 38, height: 38, borderRadius: 19, backgroundColor: '#F0F0EE', alignItems: 'center', justifyContent: 'center' }}>
                    <Ionicons name={CATEGORY_ICONS[(item.category as AuditCategory) in CATEGORY_ICONS ? (item.category as AuditCategory) : 'other']} size={18} color={Brand.graphite} />
                  </View>
                  <View style={{ flex: 1, minWidth: 0, gap: 3 }}>
                    <HText size={14} color={Brand.graphite}>{describeAuditEntry(item, t)}</HText>
                    <HText size={11} color={Palette.textSecondary}>{`${actorLabel(item, t)} · ${formatDateTime(item.createdAt, locale)}`}</HText>
                  </View>
                </View>
              ))
            )}

            {total > AUDIT_PAGE_SIZE ? (
              <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', padding: 10, borderTopWidth: 1, borderTopColor: '#EEEEEC' }}>
                <Pressable accessibilityRole="button" accessibilityLabel={t('journal.period.previous')} disabled={page <= 0} onPress={() => setPage((p) => Math.max(0, p - 1))} style={[roundLight, page <= 0 ? { opacity: 0.4 } : null]}>
                  <Ionicons name={isRtl ? 'chevron-forward' : 'chevron-back'} size={18} color={Brand.graphite} />
                </Pressable>
                <HText weight="bold" size={14} color={Brand.graphite}>{t('journal.pageOf', { page: page + 1, count: pageCount })}</HText>
                <Pressable accessibilityRole="button" accessibilityLabel={t('journal.period.next')} disabled={page >= pageCount - 1} onPress={() => setPage((p) => Math.min(pageCount - 1, p + 1))} style={[roundLight, page >= pageCount - 1 ? { opacity: 0.4 } : null]}>
                  <Ionicons name={isRtl ? 'chevron-back' : 'chevron-forward'} size={18} color={Brand.graphite} />
                </Pressable>
              </View>
            ) : null}
          </View>
        </ScrollView>
      )}

      <PickSheet visible={sheet === 'actor'} title={t('journal.filters.employee')} options={actorOptions} selected={filters.actorId ?? 'all'} onClose={() => setSheet(null)} onPick={(key) => { setFilters((f) => ({ ...f, actorId: key === 'all' ? null : key })); setSheet(null); }} />
      <PickSheet visible={sheet === 'category'} title={t('journal.filters.category')} options={categoryOptions} selected={filters.category ?? 'all'} onClose={() => setSheet(null)} onPick={(key) => { setFilters((f) => ({ ...f, category: key === 'all' ? null : (key as AuditCategory) })); setSheet(null); }} />
    </SettingsPage>
  );
}
