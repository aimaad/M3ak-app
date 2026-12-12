import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import { ActivityIndicator, Pressable, Share, View } from 'react-native';

import { Brand, Palette } from '@/constants/theme';
import { useAmountRights } from '@/features/agency/amount-rights';
import { useMyAgency } from '@/features/agency/hooks';
import { HText, MicroLabel } from '@/features/dashboard/home-ui';
import { DateChip, DateSheet } from '@/features/rentals/tickets/date-filter';
import { rangeOfPreset, type DateRange } from '@/features/rentals/tickets/date-range';
import { useLanguage } from '@/i18n/use-language';

import { ExportError, requestContractsExport, type ContractsExport } from './export-api';
import { DEFAULT_KINDS, exceedsMaxRange, EXPORT_KINDS, exportErrorKey, selectedKinds, type ExportKind } from './export-model';

/**
 * Rapports → « Exporter les contrats » : choix de la période (3 mois au plus) et des genres de PDF, puis un ZIP préparé par le serveur
 * à partir des PDF déjà stockés (rien n'est régénéré). Réservé au propriétaire et à qui voit les montants : le serveur le vérifie aussi.
 */
export function ContractsExportCard() {
  const { t } = useLanguage();
  const agencyId = useMyAgency().data?.agencyId ?? null;
  const rights = useAmountRights();
  const [range, setRange] = useState<DateRange>(() => rangeOfPreset('thisMonth'));
  const [sheetOpen, setSheetOpen] = useState(false);
  const [picked, setPicked] = useState<Record<ExportKind, boolean>>(DEFAULT_KINDS);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<ContractsExport | null>(null);

  if (!rights.canSee || !agencyId) return null;
  const kinds = selectedKinds(picked);
  const tooLong = exceedsMaxRange(range);
  const blocked = busy || kinds.length === 0 || tooLong;

  const prepare = async () => {
    setBusy(true); setError(null); setResult(null);
    try {
      setResult(await requestContractsExport({ agencyId, from: range.from, to: range.to, kinds }));
    } catch (e) {
      setError(exportErrorKey(e instanceof ExportError ? e.code : 'export_failed'));
    } finally {
      setBusy(false);
    }
  };
  const share = () => { if (result) void Share.share({ message: `${result.fileName}\n${result.url}` }); };

  return (
    <View accessibilityLabel={t('rapports.export.title')} style={{ borderWidth: 1, borderColor: Palette.border, borderRadius: 18, backgroundColor: Palette.card, padding: 16, gap: 14 }}>
      <View style={{ gap: 4 }}>
        <MicroLabel size={11} track={0.16}>{t('rapports.export.title')}</MicroLabel>
        <HText size={13} color={Palette.textSecondary}>{t('rapports.export.hint')}</HText>
      </View>

      <View style={{ gap: 6 }}>
        <HText weight="semibold" size={12} color={Palette.textSecondary}>{t('rapports.export.period')}</HText>
        <DateChip range={range} onOpen={() => setSheetOpen(true)} onClear={() => { setRange(rangeOfPreset('thisMonth')); setResult(null); }} />
        {tooLong ? <HText size={12} color={Palette.error}>{t('rapports.export.errors.range_too_long')}</HText> : null}
      </View>

      <View style={{ gap: 4 }} accessibilityRole="radiogroup">
        <HText weight="semibold" size={12} color={Palette.textSecondary}>{t('rapports.export.kinds')}</HText>
        {EXPORT_KINDS.map((kind) => {
          const on = picked[kind];
          return (
            <Pressable key={kind} onPress={() => { setPicked((p) => ({ ...p, [kind]: !p[kind] })); setResult(null); }} accessibilityRole="checkbox" accessibilityState={{ checked: on }} style={{ minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 12 }}>
              <View style={{ width: 22, height: 22, borderRadius: 6, borderWidth: 1.5, borderColor: on ? Brand.graphite : '#C9CDCF', backgroundColor: on ? Brand.graphite : Brand.white, alignItems: 'center', justifyContent: 'center' }}>
                {on ? <Ionicons name="checkmark" size={14} color={Brand.white} /> : null}
              </View>
              <HText weight="medium" size={14}>{t(`rapports.export.kind.${kind}`)}</HText>
            </Pressable>
          );
        })}
      </View>

      <Pressable onPress={() => void prepare()} disabled={blocked} accessibilityRole="button" accessibilityState={{ disabled: blocked, busy }} style={{ height: 48, borderRadius: 16, backgroundColor: Brand.graphite, alignItems: 'center', justifyContent: 'center', opacity: blocked ? 0.45 : 1, flexDirection: 'row', gap: 8 }}>
        {busy ? <ActivityIndicator color={Brand.white} /> : null}
        <HText weight="bold" size={14} color={Brand.white}>{t(busy ? 'rapports.export.preparing' : 'rapports.export.prepare')}</HText>
      </Pressable>

      {error ? <HText size={13} color={Palette.error} accessibilityRole="alert">{t(error)}</HText> : null}

      {result ? (
        <View style={{ gap: 10, borderTopWidth: 1, borderTopColor: Palette.border, paddingTop: 12 }}>
          <HText weight="semibold" size={14}>{t('rapports.export.ready', { count: result.files })}</HText>
          {result.missing > 0 ? <HText size={12} color={Palette.textSecondary}>{t('rapports.export.missing', { count: result.missing })}</HText> : null}
          <HText size={12} color={Palette.textSecondary}>{t('rapports.export.linkValidity')}</HText>
          <Pressable onPress={share} accessibilityRole="button" style={{ height: 48, borderRadius: 16, borderWidth: 1.5, borderColor: Brand.graphite, alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 8 }}>
            <Ionicons name="share-outline" size={18} color={Brand.graphite} />
            <HText weight="bold" size={14}>{t('rapports.export.share')}</HText>
          </Pressable>
        </View>
      ) : null}

      <DateSheet visible={sheetOpen} range={range} onClose={() => setSheetOpen(false)} onPick={(r) => { setRange(r); setResult(null); setError(null); setSheetOpen(false); }} />
    </View>
  );
}
