import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import { I18nManager, Pressable, View } from 'react-native';

import { TextField } from '@/components/text-field';
import { Segmented } from '@/components/form/choices';
import { TimeField } from '@/components/form/time-field';
import { Brand, Palette } from '@/constants/theme';
import { HText } from '@/features/dashboard/home-ui';
import { useLanguage } from '@/i18n/use-language';

import { BookingCalendar } from './booking-calendar';
import type { DayLevel } from './day-availability';
import { DEPARTURE_HOURS, QUICK_RANGES, quickRange, type BookingDraft, type QuickRange } from './draft';
import { ChipRow, ChoiceChip, SmallLabel } from './ui';

type Props = {
  draft: BookingDraft;
  update: (patch: Partial<BookingDraft>) => void;
  levels: Record<string, DayLevel>;
  month: string;
  onMonthChange: (month: string) => void;
  canSeePrices: boolean;
  deliveryFee: string;
  onDeliveryFee: (value: string) => void;
  /** Durée affichée sous le retour, ex. « 2 jours ». */
  durationLabel: string | null;
  today: Date;
  /** Aucune voiture libre à ces dates : la date libre la plus proche, à toucher pour la choisir. */
  suggestion: { label: string; onPick: () => void } | null;
  /** Voiture déjà choisie (venue de sa fiche ou du chat) : ses jours pris sont barrés dans le calendrier. */
  taken?: { vehicle: string; days: ReadonlySet<string> } | null;
};

const locale = (language: string) => (language === 'ar' ? 'ar-MA' : 'fr-FR');

function DayCard({ kind, day, time, active, extra, onPress }: { kind: 'start' | 'end'; day: string | null; time: string; active: boolean; extra?: string | null; onPress: () => void }) {
  const { t, language } = useLanguage();
  const label = day ? new Date(`${day}T12:00:00`).toLocaleDateString(locale(language), { weekday: 'short', day: 'numeric', month: 'short' }) : t('locations.booking.dates.pickDay');
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityState={{ selected: active }} accessibilityLabel={`${t(`locations.booking.dates.${kind}`)} ${label} ${time}`} style={{ flex: 1, minHeight: 80, borderRadius: 18, backgroundColor: Brand.white, justifyContent: 'center', gap: 3, paddingHorizontal: 14, borderWidth: active ? 1.5 : 1, borderColor: active ? Brand.orange : Palette.border }}>
      <HText weight="bold" size={11} track={0.08} color={active ? Brand.orangeUrgentText : Palette.textSecondary}>
        {t(`locations.booking.dates.${kind}`)}
      </HText>
      <HText weight="bold" size={16} numberOfLines={1}>
        {label}
      </HText>
      <HText size={13} color={Palette.textSecondary} numberOfLines={1}>
        {t('locations.booking.dates.atTime', { time })}
        {extra ? ` · ${extra}` : ''}
      </HText>
    </Pressable>
  );
}

/** Étape 1 : raccourcis, départ / retour, calendrier avec disponibilités, heures, remise et retour (agence ou livraison). */
export function DatesStep({ draft, update, levels, month, onMonthChange, canSeePrices, deliveryFee, onDeliveryFee, durationLabel, today, suggestion, taken = null }: Props) {
  const { t } = useLanguage();
  const [focus, setFocus] = useState<'start' | 'end'>(draft.start && !draft.end ? 'end' : 'start');
  const [otherStart, setOtherStart] = useState(!DEPARTURE_HOURS.includes(draft.heureDepart));
  const [otherEnd, setOtherEnd] = useState(!DEPARTURE_HOURS.includes(draft.heureRetour));

  function pickQuick(key: QuickRange) {
    const range = quickRange(key, today);
    update({ start: range.start, end: range.end, quick: key });
    onMonthChange(`${range.start.slice(0, 7)}-01`);
    setFocus('end');
  }

  return (
    <View style={{ gap: 16 }}>
      <ChipRow>
        {QUICK_RANGES.map((key) => (
          <ChoiceChip key={key} label={t(`locations.booking.quick.${key}`)} selected={draft.quick === key} onPress={() => pickQuick(key)} />
        ))}
      </ChipRow>

      <View style={{ flexDirection: 'row', gap: 10 }}>
        <DayCard kind="start" day={draft.start} time={draft.heureDepart} active={focus === 'start'} onPress={() => setFocus('start')} />
        <View style={{ position: 'absolute', start: '50%', top: '50%', marginStart: -14, marginTop: -14, width: 28, height: 28, borderRadius: 14, backgroundColor: Brand.graphite, borderWidth: 3, borderColor: Palette.surface, alignItems: 'center', justifyContent: 'center', zIndex: 2 }}>
          <Ionicons name={I18nManager.isRTL ? 'arrow-back' : 'arrow-forward'} size={12} color={Brand.white} />
        </View>
        <DayCard kind="end" day={draft.end} time={draft.heureRetour} extra={durationLabel} active={focus === 'end'} onPress={() => setFocus('end')} />
      </View>

      {suggestion ? (
        <Pressable onPress={suggestion.onPick} accessibilityRole="button" accessibilityLabel={`${t('locations.booking.dates.suggestion', { date: suggestion.label })} ${t('locations.booking.dates.suggestionPick')}`} style={{ minHeight: 56, borderRadius: 16, borderWidth: 1, borderColor: Brand.suggestBorder, backgroundColor: Brand.suggestFill, flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 14 }}>
          <Ionicons name="calendar-outline" size={18} color={Brand.orangeUrgentText} />
          <HText weight="semibold" size={13} style={{ flex: 1 }}>
            {t('locations.booking.dates.suggestion', { date: suggestion.label })}
          </HText>
          <HText weight="bold" size={13} color={Brand.orangeUrgentText}>
            {t('locations.booking.dates.suggestionPick')}
          </HText>
        </Pressable>
      ) : null}

      <BookingCalendar
        value={{ start: draft.start, end: draft.end }}
        levels={levels}
        month={month}
        onMonthChange={onMonthChange}
        takenDays={taken?.days}
        takenLabel={taken?.vehicle ?? null}
        onChange={(range) => {
          update({ start: range.start, end: range.end, quick: null });
          setFocus(range.start && !range.end ? 'end' : 'start');
        }}
      />

      <View style={{ gap: 8 }}>
        <SmallLabel>{t('locations.booking.dates.departureTime')}</SmallLabel>
        <ChipRow>
          {DEPARTURE_HOURS.map((hour) => (
            <ChoiceChip key={hour} label={hour} height={40} selected={!otherStart && draft.heureDepart === hour} onPress={() => { setOtherStart(false); update({ heureDepart: hour }); }} />
          ))}
          <ChoiceChip label={t('locations.booking.dates.otherTime')} selected={otherStart} onPress={() => setOtherStart(true)} />
        </ChipRow>
        {otherStart ? <TimeField native label={t('locations.booking.dates.departureTime')} value={draft.heureDepart} onChange={(time) => update({ heureDepart: time })} /> : null}
      </View>

      <View style={{ gap: 8 }}>
        <SmallLabel>{t('locations.booking.dates.returnTime')}</SmallLabel>
        <ChipRow>
          {DEPARTURE_HOURS.map((hour) => (
            <ChoiceChip key={hour} label={hour} height={40} selected={!otherEnd && draft.heureRetour === hour} onPress={() => { setOtherEnd(false); update({ heureRetour: hour }); }} />
          ))}
          <ChoiceChip label={t('locations.booking.dates.otherTime')} selected={otherEnd} onPress={() => setOtherEnd(true)} />
        </ChipRow>
        {otherEnd ? <TimeField native label={t('locations.booking.dates.returnTime')} value={draft.heureRetour} onChange={(time) => update({ heureRetour: time })} /> : null}
      </View>

      <View style={{ gap: 8 }}>
        <Segmented
          label={t('locations.booking.dates.handover')}
          value={draft.delivery ? 'delivery' : 'agency'}
          options={[
            { value: 'agency', label: t('locations.booking.dates.atAgency') },
            { value: 'delivery', label: t('locations.booking.dates.delivery') },
          ]}
          onChange={(value) => update({ delivery: value === 'delivery' })}
        />
        {draft.delivery ? (
          <View style={{ gap: 10 }}>
            <TextField label={t('locations.booking.dates.address')} value={draft.adresse} onChangeText={(adresse) => update({ adresse })} placeholder={t('locations.booking.dates.addressPlaceholder')} />
            {canSeePrices ? (
              <TextField label={t('locations.booking.dates.deliveryFee')} optional value={deliveryFee} onChangeText={onDeliveryFee} keyboardType="number-pad" placeholder="0" />
            ) : null}
          </View>
        ) : null}
      </View>
    </View>
  );
}
