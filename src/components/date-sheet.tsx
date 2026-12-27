import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { Calendar, type DateData } from 'react-native-calendars';

import { Brand, Palette } from '@/constants/theme';
import { HText } from '@/features/dashboard/home-ui';
import { setCalendarLocale } from '@/features/rentals/calendar-locale';
import { CALENDAR_THEME } from '@/features/rentals/calendar-theme';
import { useLanguage } from '@/i18n/use-language';

import { clampDay, withYear, yearAllowed, yearPageStart, yearsOfPage, YEARS_PER_PAGE } from './date-sheet-logic';
import { DraggableSheet } from './draggable-sheet';

const INK = '#212528';

function todayKey(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/**
 * Sélecteur de date de toute l'app : une fenêtre qui monte du bas (qu'on glisse vers le bas pour fermer) avec le calendrier du mois.
 * Toucher l'année en haut ouvre une grille d'années (pratique pour une date de naissance) ; toucher un jour choisit la date et ferme.
 */
export function DateSheet({ visible, title, value, minDate, maxDate, onPick, onClose }: {
  visible: boolean; title: string; value: string | null; minDate?: string; maxDate?: string; onPick: (iso: string) => void; onClose: () => void;
}) {
  const { t, language } = useLanguage();
  setCalendarLocale(language);
  const isRtl = language === 'ar';
  const today = todayKey();
  const start = clampDay(value ?? today, minDate, maxDate);
  const [cursor, setCursor] = useState(start);
  const [jump, setJump] = useState(0);
  const [years, setYears] = useState<number | null>(null);
  const [wasVisible, setWasVisible] = useState(false);

  // À chaque ouverture : on repart de la valeur actuelle.
  if (visible !== wasVisible) {
    setWasVisible(visible);
    if (visible) {
      setCursor(start);
      setYears(null);
      setJump((n) => n + 1);
    }
  }

  const cursorYear = Number(cursor.slice(0, 4));
  const marks = value ? { [value]: { selected: true, selectedColor: Brand.graphite } } : {};
  const todayAllowed = clampDay(today, minDate, maxDate) === today;

  const choose = (iso: string) => {
    onPick(iso);
    onClose();
  };

  return (
    <DraggableSheet visible={visible} title={title} onClose={onClose}>
      <Pressable onPress={() => setYears(years === null ? yearPageStart(cursorYear) : null)} accessibilityRole="button" accessibilityLabel={t('form.pickYear')}
        style={{ alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 40, borderRadius: 20, paddingHorizontal: 14, backgroundColor: years === null ? '#F0F0EE' : INK }}>
        <HText font="display" weight="bold" size={15} color={years === null ? Brand.graphite : Brand.white}>{String(cursorYear)}</HText>
        <Ionicons name={years === null ? 'chevron-down' : 'chevron-up'} size={15} color={years === null ? Palette.textSecondary : Brand.white} />
      </Pressable>

      {years !== null ? (
        <View style={{ gap: 10 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
            <Pressable onPress={() => setYears(years - YEARS_PER_PAGE)} accessibilityRole="button" accessibilityLabel={t('locations.calendar.list.prev')} hitSlop={8} style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: '#F0F0EE', alignItems: 'center', justifyContent: 'center' }}>
              <Ionicons name={isRtl ? 'chevron-forward' : 'chevron-back'} size={18} color={Brand.graphite} />
            </Pressable>
            <HText weight="bold" size={14} color={Brand.graphite}>{`${years} – ${years + YEARS_PER_PAGE - 1}`}</HText>
            <Pressable onPress={() => setYears(years + YEARS_PER_PAGE)} accessibilityRole="button" accessibilityLabel={t('locations.calendar.list.next')} hitSlop={8} style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: '#F0F0EE', alignItems: 'center', justifyContent: 'center' }}>
              <Ionicons name={isRtl ? 'chevron-back' : 'chevron-forward'} size={18} color={Brand.graphite} />
            </Pressable>
          </View>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {yearsOfPage(years).map((year) => {
              const allowed = yearAllowed(year, minDate, maxDate);
              const on = year === cursorYear;
              return (
                <Pressable key={year} disabled={!allowed} accessibilityRole="button" accessibilityState={{ selected: on, disabled: !allowed }}
                  onPress={() => { setCursor(clampDay(withYear(cursor, year), minDate, maxDate)); setJump((n) => n + 1); setYears(null); }}
                  style={{ width: '23%', flexGrow: 1, minHeight: 48, borderRadius: 16, alignItems: 'center', justifyContent: 'center', backgroundColor: on ? INK : '#F0F0EE', opacity: allowed ? 1 : 0.35 }}>
                  <HText weight="bold" size={14} color={on ? Brand.white : Brand.graphite}>{String(year)}</HText>
                </Pressable>
              );
            })}
          </View>
        </View>
      ) : (
        <Calendar
          key={`${language}-${jump}`}
          firstDay={1}
          current={cursor}
          minDate={minDate}
          maxDate={maxDate}
          markedDates={marks}
          enableSwipeMonths
          onMonthChange={(m: DateData) => setCursor(m.dateString)}
          onDayPress={(d: DateData) => choose(d.dateString)}
          theme={CALENDAR_THEME}
        />
      )}

      {todayAllowed ? (
        <Pressable onPress={() => choose(today)} accessibilityRole="button" style={{ minHeight: 52, borderRadius: 26, alignItems: 'center', justifyContent: 'center', backgroundColor: '#F0F0EE' }}>
          <HText weight="bold" size={14} color={Brand.graphite}>{t('form.today')}</HText>
        </Pressable>
      ) : null}
    </DraggableSheet>
  );
}
