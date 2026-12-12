import { Ionicons } from '@expo/vector-icons';
import { useMemo, useState } from 'react';
import { Modal, Pressable, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Brand, Palette } from '@/constants/theme';
import { HText } from '@/features/dashboard/home-ui';
import { useLanguage } from '@/i18n/use-language';

import { customRange, DATE_PRESETS, formatDays, monthDays, rangeOfPreset, type DatePreset, type DateRange } from './date-range';

/** Texte de la pastille : « Toutes les dates », le nom du choix rapide (« Aujourd'hui ») ou les jours (« 1 – 7 déc. »). */
export function useRangeLabel() {
  const { t, language } = useLanguage();
  return (range: DateRange | null) => (range === null ? t('locations.wallet.dates.all') : range.preset ? t(`locations.wallet.dates.presets.${range.preset}`) : formatDays(range, language));
}

/** Pastille sous le titre : icône calendrier + période. Filtre actif : graphite, avec une croix pour le retirer. */
export function DateChip({ range, onOpen, onClear }: { range: DateRange | null; onOpen: () => void; onClear: () => void }) {
  const { t } = useLanguage();
  const labelOf = useRangeLabel();
  const label = labelOf(range);
  const active = range !== null;
  return (
    <View style={{ flexDirection: 'row', alignSelf: 'flex-start', alignItems: 'center', height: 40, borderRadius: 20, backgroundColor: active ? Brand.graphite : Brand.white, borderWidth: 1, borderColor: active ? Brand.graphite : Palette.border, overflow: 'hidden' }}>
      <Pressable onPress={onOpen} accessibilityRole="button" accessibilityLabel={t('locations.wallet.dates.chipLabel', { value: label })} style={{ height: 40, flexDirection: 'row', alignItems: 'center', gap: 8, paddingStart: 14, paddingEnd: active ? 8 : 14 }}>
        <Ionicons name="calendar-outline" size={16} color={active ? Brand.white : Brand.graphite} />
        <HText weight="semibold" size={13} color={active ? Brand.white : Brand.graphite}>{label}</HText>
      </Pressable>
      {active ? (
        <Pressable onPress={onClear} accessibilityRole="button" accessibilityLabel={t('locations.wallet.dates.clear')} hitSlop={6} style={{ width: 36, height: 40, alignItems: 'center', justifyContent: 'center' }}>
          <Ionicons name="close" size={16} color={Brand.white} />
        </Pressable>
      ) : null}
    </View>
  );
}

const dayStart = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();

/** Calendrier d'un mois (semaine du lundi au dimanche) : premier jour puis dernier jour. */
function MonthPicker({ start, end, onPick }: { start: Date | null; end: Date | null; onPick: (d: Date) => void }) {
  const { t, language } = useLanguage();
  const locale = language === 'ar' ? 'ar-MA' : 'fr-FR';
  const [cursor, setCursor] = useState(() => { const base = start ?? new Date(); return new Date(base.getFullYear(), base.getMonth(), 1); });
  const title = cursor.toLocaleDateString(locale, { month: 'long', year: 'numeric' });
  const weekdays = useMemo(() => Array.from({ length: 7 }, (_, i) => new Date(2024, 0, 1 + i).toLocaleDateString(locale, { weekday: 'narrow' })), [locale]);
  const lead = (cursor.getDay() + 6) % 7; // lundi = 0
  const total = monthDays(cursor.getFullYear(), cursor.getMonth());
  const cells: (number | null)[] = [...Array.from({ length: lead }, () => null), ...Array.from({ length: total }, (_, i) => i + 1)];
  while (cells.length % 7 !== 0) cells.push(null);
  const rows = Array.from({ length: cells.length / 7 }, (_, r) => cells.slice(r * 7, r * 7 + 7));
  const rtl = language === 'ar';
  const s = start ? dayStart(start) : null;
  const e = end ? dayStart(end) : s;
  const navButton = (dir: -1 | 1) => (
    <Pressable onPress={() => setCursor(new Date(cursor.getFullYear(), cursor.getMonth() + dir, 1))} accessibilityRole="button" accessibilityLabel={t(dir < 0 ? 'locations.wallet.dates.prevMonth' : 'locations.wallet.dates.nextMonth')} hitSlop={6} style={{ width: 40, height: 40, borderRadius: 20, borderWidth: 1, borderColor: Palette.border, alignItems: 'center', justifyContent: 'center' }}>
      <Ionicons name={(dir < 0) !== rtl ? 'chevron-back' : 'chevron-forward'} size={16} color={Brand.graphite} />
    </Pressable>
  );
  return (
    <View style={{ gap: 8 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        {navButton(-1)}
        <HText weight="bold" size={15} accessibilityRole="header">{title}</HText>
        {navButton(1)}
      </View>
      <View style={{ flexDirection: 'row' }}>
        {weekdays.map((w, i) => <View key={i} style={{ flex: 1, alignItems: 'center', paddingVertical: 4 }}><HText weight="semibold" size={11} color={Palette.textSecondary}>{w}</HText></View>)}
      </View>
      {rows.map((row, r) => (
        <View key={r} style={{ flexDirection: 'row' }}>
          {row.map((day, i) => {
            if (day === null) return <View key={i} style={{ flex: 1, height: 40 }} />;
            const date = new Date(cursor.getFullYear(), cursor.getMonth(), day);
            const ms = date.getTime();
            const edge = s !== null && (ms === s || ms === e);
            const inside = s !== null && e !== null && ms > Math.min(s, e) && ms < Math.max(s, e);
            return (
              <Pressable key={i} onPress={() => onPick(date)} accessibilityRole="button" accessibilityState={{ selected: edge || inside }} accessibilityLabel={date.toLocaleDateString(locale, { weekday: 'long', day: 'numeric', month: 'long' })}
                style={{ flex: 1, height: 40, alignItems: 'center', justifyContent: 'center', backgroundColor: inside ? '#ECEDED' : 'transparent' }}>
                <View style={{ width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center', backgroundColor: edge ? Brand.graphite : 'transparent' }}>
                  <HText weight={edge ? 'bold' : 'medium'} size={14} color={edge ? Brand.white : Brand.graphite}>{String(day)}</HText>
                </View>
              </Pressable>
            );
          })}
        </View>
      ))}
    </View>
  );
}

/** Feuille du bas : choix rapides, puis « Choisir des dates » (calendrier : premier jour, dernier jour). */
export function DateSheet({ visible, range, onClose, onPick }: { visible: boolean; range: DateRange | null; onClose: () => void; onPick: (range: DateRange) => void }) {
  const { t } = useLanguage();
  const insets = useSafeAreaInsets();
  const [custom, setCustom] = useState(false);
  const [first, setFirst] = useState<Date | null>(null);
  const [last, setLast] = useState<Date | null>(null);
  const close = () => { setCustom(false); onClose(); };
  const pickPreset = (p: DatePreset) => { setCustom(false); onPick(rangeOfPreset(p)); };
  const openCustom = () => {
    // Le calendrier reprend la période déjà choisie.
    setFirst(range ? range.from : null);
    setLast(range ? new Date(range.to.getFullYear(), range.to.getMonth(), range.to.getDate() - 1) : null);
    setCustom(true);
  };
  const tapDay = (d: Date) => {
    if (first === null || last !== null) { setFirst(d); setLast(null); return; }
    setLast(d);
  };
  const apply = () => { if (first) { setCustom(false); onPick(customRange(first, last)); } };
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={close} statusBarTranslucent>
      <Pressable onPress={close} accessibilityRole="button" accessibilityLabel={t('common.close')} style={{ flex: 1, backgroundColor: 'rgba(32,37,39,0.45)' }} />
      <View accessibilityViewIsModal style={{ backgroundColor: Brand.white, borderTopLeftRadius: 24, borderTopRightRadius: 24, paddingHorizontal: 20, paddingTop: 10, paddingBottom: insets.bottom + 20, gap: 14 }}>
        <View style={{ alignSelf: 'center', width: 40, height: 4, borderRadius: 2, backgroundColor: '#DADDDE' }} />
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
          <HText font="display" weight="bold" size={20} accessibilityRole="header">{t('locations.wallet.dates.sheetTitle')}</HText>
          {custom ? (
            <Pressable onPress={() => setCustom(false)} accessibilityRole="button" hitSlop={8}><HText weight="semibold" size={13} color={Palette.textSecondary}>{t('locations.wallet.dates.back')}</HText></Pressable>
          ) : null}
        </View>
        {custom ? (
          <>
            <HText size={12} color={Palette.textSecondary}>{t(first && !last ? 'locations.wallet.dates.pickEnd' : 'locations.wallet.dates.pickStart')}</HText>
            <MonthPicker start={first} end={last} onPick={tapDay} />
            <Pressable onPress={apply} disabled={!first} accessibilityRole="button" accessibilityState={{ disabled: !first }} style={{ height: 48, borderRadius: 16, backgroundColor: Brand.graphite, alignItems: 'center', justifyContent: 'center', opacity: first ? 1 : 0.4 }}>
              <HText weight="bold" size={14} color={Brand.white}>{t('locations.wallet.dates.apply')}</HText>
            </Pressable>
          </>
        ) : (
          <View style={{ gap: 8 }}>
            {DATE_PRESETS.map((p) => {
              const on = range?.preset === p;
              return (
                <Pressable key={p} onPress={() => pickPreset(p)} accessibilityRole="radio" accessibilityState={{ checked: on, selected: on }} style={{ minHeight: 48, borderRadius: 14, paddingHorizontal: 16, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', backgroundColor: on ? Brand.graphite : '#F1F2F2' }}>
                  <HText weight="semibold" size={14} color={on ? Brand.white : Brand.graphite}>{t(`locations.wallet.dates.presets.${p}`)}</HText>
                  {on ? <Ionicons name="checkmark" size={18} color={Brand.white} /> : null}
                </Pressable>
              );
            })}
            <Pressable onPress={openCustom} accessibilityRole="button" style={{ minHeight: 48, borderRadius: 14, paddingHorizontal: 16, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', borderWidth: 1.5, borderStyle: 'dashed', borderColor: '#C9CDCF' }}>
              <HText weight="semibold" size={14}>{t('locations.wallet.dates.custom')}</HText>
              <Ionicons name="calendar-outline" size={18} color={Brand.graphite} />
            </Pressable>
          </View>
        )}
      </View>
    </Modal>
  );
}
