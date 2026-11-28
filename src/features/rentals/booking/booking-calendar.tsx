import { Ionicons } from '@expo/vector-icons';
import { useEffect, useRef, useState } from 'react';
import { I18nManager, PanResponder, Pressable, View, type HostInstance } from 'react-native';
import { Calendar, LocaleConfig, type DateData } from 'react-native-calendars';

import { Brand, Palette } from '@/constants/theme';
import { HText } from '@/features/dashboard/home-ui';
import { useLanguage } from '@/i18n/use-language';

import { setCalendarLocale } from '../calendar-locale';
import { dayAtPoint, dragRange } from './calendar-geometry';
import { localDay, type DayLevel } from './day-availability';

const RANGE_FILL = '#FFF1EA';
const DOT: Record<DayLevel, string | null> = { ok: null, few: '#E0B000', full: '#C42B4B' };
// Lettres des jours de la semaine (lundi en premier) : propres à ce calendrier, sans toucher aux réglages globaux de la librairie.
const WEEKDAY_LETTERS = { fr: ['L', 'M', 'M', 'J', 'V', 'S', 'D'], ar: ['إ', 'ث', 'أ', 'خ', 'ج', 'س', 'ح'] } as const;

export type BookingRange = { start: string | null; end: string | null };

type Props = {
  value: BookingRange;
  onChange: (range: BookingRange) => void;
  /** Niveau de disponibilité par jour (AAAA-MM-JJ) : un point jaune ou rouge sous le chiffre. */
  levels: Record<string, DayLevel>;
  /** Premier jour du mois affiché (AAAA-MM-01) : le parent calcule les disponibilités de ce mois. */
  month: string;
  onMonthChange: (month: string) => void;
  /** Jours où la voiture déjà choisie est prise : grisés et barrés (ils restent touchables : un retour le matin permet un départ l'après-midi). */
  takenDays?: ReadonlySet<string>;
  /** Nom de la voiture, pour la légende sous le calendrier. */
  takenLabel?: string | null;
};

function shiftMonth(month: string, delta: number): string {
  const [y, m] = month.split('-').map(Number);
  return localDay(new Date(y, m - 1 + delta, 1));
}

/** Choix d'une période : départ puis retour. Jours passés non sélectionnables ; un retour avant le départ recommence la sélection. */
export function BookingCalendar({ value, onChange, levels, month, onMonthChange, takenDays, takenLabel }: Props) {
  const { language, t } = useLanguage();
  setCalendarLocale(language);
  const lang = language === 'ar' ? 'ar' : 'fr';
  const today = localDay(new Date());
  const [y, m] = month.split('-').map(Number);
  const title = `${LocaleConfig.locales[lang].monthNames[m - 1]} ${y}`;
  const prevDisabled = shiftMonth(month, 1) <= today.slice(0, 7) + '-01' && month <= today.slice(0, 7) + '-01';

  function pick(day: string) {
    if (day < today) return;
    if (!value.start || value.end || day < value.start) onChange({ start: day, end: null });
    else onChange({ start: value.start, end: day });
  }

  // Glisser pour choisir : on pose le doigt sur le premier jour et on le fait glisser jusqu'au dernier. Un simple toucher marche toujours ;
  // le glissement ne démarre qu'après un petit déplacement, surtout horizontal ou en diagonale (un glissement vertical fait défiler la page).
  const gridRef = useRef<HostInstance>(null);
  const live = useRef({ month, today, onChange });
  useEffect(() => {
    live.current = { month, today, onChange };
  });
  const [grid] = useState(() => ({ width: 0, left: 0, top: 0, startDay: null as string | null }));
  // Les gestionnaires lisent la valeur la plus récente par `live` : ils ne tournent jamais pendant l'affichage.
  // eslint-disable-next-line react-hooks/refs
  const [pan] = useState(() =>
    PanResponder.create({
      onMoveShouldSetPanResponder: (_event, g) => Math.hypot(g.dx, g.dy) > 10 && Math.abs(g.dx) >= Math.abs(g.dy) * 0.6,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: (_event, g) => {
        grid.startDay = null;
        gridRef.current?.measureInWindow((left, top, width) => {
          grid.left = left;
          grid.top = top;
          grid.width = width;
          const first = dayAtPoint(live.current.month, g.x0 - left, g.y0 - top, width, I18nManager.isRTL);
          if (first) {
            grid.startDay = first;
            const range = dragRange(first, first, live.current.today);
            live.current.onChange({ start: range.start, end: range.end });
          }
        });
      },
      onPanResponderMove: (_event, g) => {
        if (!grid.startDay) return;
        const day = dayAtPoint(live.current.month, g.moveX - grid.left, g.moveY - grid.top, grid.width, I18nManager.isRTL);
        if (!day) return;
        const range = dragRange(grid.startDay, day, live.current.today);
        live.current.onChange({ start: range.start, end: range.end });
      },
    })
  );

  const NextIcon = I18nManager.isRTL ? 'chevron-back' : 'chevron-forward';
  const PrevIcon = I18nManager.isRTL ? 'chevron-forward' : 'chevron-back';

  return (
    <View style={{ backgroundColor: Brand.white, borderWidth: 1, borderColor: Palette.border, borderRadius: 22, paddingHorizontal: 12, paddingTop: 14, paddingBottom: 10 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 4, paddingBottom: 8 }}>
        <Pressable onPress={() => onMonthChange(shiftMonth(month, -1))} disabled={prevDisabled} accessibilityRole="button" accessibilityLabel={t('locations.booking.calendar.prevMonth')} style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}>
          <View style={{ width: 36, height: 36, borderRadius: 18, backgroundColor: Palette.surface, alignItems: 'center', justifyContent: 'center', opacity: prevDisabled ? 0.4 : 1 }}>
            <Ionicons name={PrevIcon} size={16} color={Brand.graphite} />
          </View>
        </Pressable>
        <HText font="display" weight="bold" size={15} accessibilityRole="header">
          {title}
        </HText>
        <Pressable onPress={() => onMonthChange(shiftMonth(month, 1))} accessibilityRole="button" accessibilityLabel={t('locations.booking.calendar.nextMonth')} style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}>
          <View style={{ width: 36, height: 36, borderRadius: 18, backgroundColor: Palette.surface, alignItems: 'center', justifyContent: 'center' }}>
            <Ionicons name={NextIcon} size={16} color={Brand.graphite} />
          </View>
        </Pressable>
      </View>
      <View style={{ flexDirection: 'row' }}>
        {WEEKDAY_LETTERS[lang].map((letter, i) => (
          <View key={i} style={{ flex: 1, height: 24, alignItems: 'center', justifyContent: 'center' }}>
            <HText weight="semibold" size={11} color={Palette.textSecondary}>
              {letter}
            </HText>
          </View>
        ))}
      </View>
      <View ref={gridRef} collapsable={false} {...pan.panHandlers}>
      <Calendar
        key={month}
        current={month}
        firstDay={1}
        hideArrows
        hideExtraDays
        hideDayNames
        renderHeader={() => <View />}
        enableSwipeMonths={false}
        theme={{ calendarBackground: Brand.white, 'stylesheet.calendar.header': { header: { height: 0, opacity: 0 } }, 'stylesheet.calendar.main': { week: { marginVertical: 0, marginHorizontal: 0, flexDirection: 'row', justifyContent: 'space-around' }, container: { paddingLeft: 0, paddingRight: 0 }, monthView: { backgroundColor: Brand.white } } } as never}
        style={{ paddingLeft: 0, paddingRight: 0 }}
        dayComponent={({ date }: { date?: DateData }) => {
          if (!date) return <View />;
          const day = date.dateString;
          const past = day < today;
          const start = value.start === day;
          const end = value.end === day;
          const edge = start || end;
          const inRange = !!value.start && !!value.end && day >= value.start && day <= value.end;
          const taken = !past && !!takenDays?.has(day);
          const dot = past || taken ? null : DOT[levels[day] ?? 'ok'];
          // Coins arrondis aux deux bouts de la plage : en arabe le départ est à droite (rayons physiques, choisis selon le sens).
          const leftRound = I18nManager.isRTL ? end : start;
          const rightRound = I18nManager.isRTL ? start : end;
          return (
            <View style={{ width: '100%', height: 40, alignItems: 'center', justifyContent: 'center' }}>
              {inRange && value.start !== value.end ? (
                <View style={{ position: 'absolute', top: 0, bottom: 0, start: 0, end: 0, backgroundColor: RANGE_FILL, borderTopLeftRadius: leftRound ? 20 : 0, borderBottomLeftRadius: leftRound ? 20 : 0, borderTopRightRadius: rightRound ? 20 : 0, borderBottomRightRadius: rightRound ? 20 : 0 }} />
              ) : null}
              <Pressable
                onPress={() => pick(day)}
                disabled={past}
                accessibilityRole="button"
                accessibilityLabel={`${date.day} ${LocaleConfig.locales[lang].monthNames[date.month - 1]}${taken && takenLabel ? ` — ${t('locations.booking.calendar.taken', { vehicle: takenLabel })}` : ''}`}
                accessibilityState={{ disabled: past, selected: edge }}
                style={{ width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center', backgroundColor: edge ? Brand.orange : 'transparent' }}
              >
                <HText weight={edge ? 'bold' : 'medium'} size={14} color={edge ? Brand.white : past || taken ? Palette.textMuted : Palette.textPrimary} style={taken && !edge ? { textDecorationLine: 'line-through' } : undefined}>
                  {String(date.day)}
                </HText>
                {dot ? <View style={{ position: 'absolute', bottom: 3, width: 4, height: 4, borderRadius: 2, backgroundColor: edge ? Brand.white : dot }} /> : null}
              </Pressable>
            </View>
          );
        }}
      />
      </View>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14, paddingHorizontal: 4, paddingTop: 8, flexWrap: 'wrap' }}>
        <Legend color={DOT.few as string} label={t('locations.booking.calendar.few')} />
        <Legend color={DOT.full as string} label={t('locations.booking.calendar.full')} />
        {takenDays && takenDays.size > 0 && takenLabel ? (
          <HText size={11} color={Palette.textSecondary} style={{ textDecorationLine: 'line-through' }}>
            {t('locations.booking.calendar.taken', { vehicle: takenLabel })}
          </HText>
        ) : null}
      </View>
      <HText size={11} color={Palette.textSecondary} style={{ paddingHorizontal: 4, paddingTop: 6 }}>
        {t('locations.booking.calendar.dragHint')}
      </HText>
    </View>
  );
}

function Legend({ color, label }: { color: string; label: string }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
      <View style={{ width: 5, height: 5, borderRadius: 3, backgroundColor: color }} />
      <HText size={11} color={Palette.textSecondary}>
        {label}
      </HText>
    </View>
  );
}

