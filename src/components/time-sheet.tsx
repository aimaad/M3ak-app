import { useState } from 'react';
import { Pressable, View } from 'react-native';

import { Brand } from '@/constants/theme';
import { HText, MicroLabel } from '@/features/dashboard/home-ui';
import { useLanguage } from '@/i18n/use-language';

import { DraggableSheet } from './draggable-sheet';
import { formatTime, HOURS, minuteOptions, pad2, parseTime } from './time-sheet-logic';

const INK = '#212528';

/** Sélecteur d'heure : fenêtre qui monte du bas, grille des heures (0-23) puis des minutes (pas de 5), bouton OK. Se ferme en glissant vers le bas. */
export function TimeSheet({ visible, title, value, onPick, onClose }: { visible: boolean; title: string; value: string | null; onPick: (time: string) => void; onClose: () => void }) {
  const { t } = useLanguage();
  const [hour, setHour] = useState(0);
  const [minute, setMinute] = useState(0);
  const [wasVisible, setWasVisible] = useState(false);

  // À chaque ouverture : on repart de la valeur actuelle.
  if (visible !== wasVisible) {
    setWasVisible(visible);
    if (visible) {
      const start = parseTime(value);
      setHour(start.hour);
      setMinute(start.minute);
    }
  }

  const cell = (label: string, on: boolean, onPress: () => void) => (
    <Pressable key={label} onPress={onPress} accessibilityRole="button" accessibilityState={{ selected: on }}
      style={{ width: '15%', flexGrow: 1, minHeight: 46, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: on ? INK : '#F0F0EE' }}>
      <HText weight="bold" size={15} color={on ? Brand.white : Brand.graphite}>{label}</HText>
    </Pressable>
  );

  return (
    <DraggableSheet visible={visible} title={title} onClose={onClose}>
      <View style={{ alignItems: 'center' }}>
        <HText font="display" weight="bold" size={44} color={Brand.graphite}>{formatTime(hour, minute)}</HText>
      </View>
      <MicroLabel>{t('form.hours')}</MicroLabel>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>{HOURS.map((h) => cell(pad2(h), h === hour, () => setHour(h)))}</View>
      <MicroLabel>{t('form.minutes')}</MicroLabel>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>{minuteOptions(minute).map((m) => cell(pad2(m), m === minute, () => setMinute(m)))}</View>
      <Pressable onPress={() => { onPick(formatTime(hour, minute)); onClose(); }} accessibilityRole="button" style={{ minHeight: 54, borderRadius: 27, alignItems: 'center', justifyContent: 'center', backgroundColor: Brand.orange }}>
        <HText weight="bold" size={15} color={Brand.white}>{t('form.done')}</HText>
      </Pressable>
    </DraggableSheet>
  );
}
