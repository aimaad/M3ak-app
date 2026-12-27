import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { Calendar, type DateData } from 'react-native-calendars';

import { Brand, Palette } from '@/constants/theme';
import { setCalendarLocale } from '@/features/rentals/calendar-locale';
import { CALENDAR_THEME } from '@/features/rentals/calendar-theme';
import { addDays, localDay } from '@/features/rentals/booking/day-availability';
import { useLanguage } from '@/i18n/use-language';

import { HText } from './home-ui';
import type { Period } from './period-availability';

export type PickEdge = 'from' | 'to';

/** Applique un jour touché dans le calendrier : « Du » (le « Au » suit s'il est avant), ou « Au » (avant le départ : il devient le départ). */
export function applyPick(value: Period, edge: PickEdge, day: string): Period {
  if (edge === 'from') return { from: day, to: value.to < day ? day : value.to };
  return day < value.from ? { from: day, to: day } : { from: value.from, to: day };
}

const INK = '#212528';

/**
 * Choix d'une période « Du … Au … » : deux cases (jamais de fenêtre native qui peut ne pas s'ouvrir) et, au toucher, un vrai calendrier
 * affiché juste dessous. On touche « Du » puis un jour, le calendrier passe à « Au » : on touche le jour de retour et il se referme.
 */
export function PeriodPicker({ value, onChange }: { value: Period; onChange: (next: Period) => void }) {
  const { t, language } = useLanguage();
  setCalendarLocale(language);
  const locale = language === 'ar' ? 'ar-MA' : 'fr-FR';
  const [edge, setEdge] = useState<PickEdge | null>(null);
  const today = localDay(new Date());

  const show = (day: string) => (/^\d{4}-\d{2}-\d{2}$/.test(day) ? new Date(`${day}T12:00:00`).toLocaleDateString(locale, { weekday: 'short', day: 'numeric', month: 'short' }) : '—');

  const marks: Record<string, { selected: true; selectedColor: string }> = {};
  for (let day = value.from, n = 0; day <= value.to && n < 400; day = addDays(day, 1), n++) {
    marks[day] = { selected: true, selectedColor: day === value.from || day === value.to ? Palette.primary : '#F4C2A8' };
  }

  const box = (which: PickEdge, label: string, day: string) => {
    const on = edge === which;
    return (
      <Pressable key={which} onPress={() => setEdge(on ? null : which)} accessibilityRole="button" accessibilityState={{ expanded: on }} accessibilityLabel={`${label} ${show(day)}`}
        style={{ flex: 1, minHeight: 60, borderRadius: 16, paddingHorizontal: 14, paddingVertical: 8, justifyContent: 'center', gap: 2, backgroundColor: on ? INK : '#F0F0EE' }}>
        <HText weight="bold" size={11} color={on ? Brand.mutedOnDark : Palette.textSecondary}>{label}</HText>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}>
          <HText weight="bold" size={14} color={on ? Brand.white : Brand.graphite} numberOfLines={1} style={{ flexShrink: 1 }}>{show(day)}</HText>
          <Ionicons name="calendar-outline" size={17} color={on ? Brand.white : Palette.textSecondary} />
        </View>
      </Pressable>
    );
  };

  return (
    <View style={{ gap: 10 }}>
      <View style={{ flexDirection: 'row', gap: 10 }}>
        {box('from', t('accueil.home.avail.from'), value.from)}
        {box('to', t('accueil.home.avail.to'), value.to)}
      </View>
      {edge ? (
        <View style={{ borderRadius: 18, overflow: 'hidden', borderWidth: 1, borderColor: Palette.border }}>
          <Calendar
            key={`${language}-${edge}`}
            firstDay={1}
            current={edge === 'from' ? value.from : value.to}
            minDate={edge === 'from' ? today : value.from > today ? value.from : today}
            markedDates={marks}
            enableSwipeMonths
            theme={CALENDAR_THEME}
            onDayPress={(d: DateData) => {
              onChange(applyPick(value, edge, d.dateString));
              setEdge(edge === 'from' ? 'to' : null);
            }}
          />
        </View>
      ) : null}
    </View>
  );
}
