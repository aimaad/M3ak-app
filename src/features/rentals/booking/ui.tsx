import { Ionicons } from '@expo/vector-icons';
import type { ReactNode } from 'react';
import { I18nManager, Pressable, ScrollView, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Brand, HomeFonts, homeTextFont, Palette, Shadows } from '@/constants/theme';
import { plateKind, splitPlate } from '@/features/vehicles/add/plate';
import { HText } from '@/features/dashboard/home-ui';
import { isolatePlate } from '@/features/vehicles/plate-bidi';
import { useLanguage } from '@/i18n/use-language';

import { BOOKING_STEPS, type BookingStep } from './draft';

/** Pastille ronde de 44 px (fermer, retour). */
export function RoundButton({ icon, label, onPress }: { icon: 'close' | 'back'; label: string; onPress: () => void }) {
  const name = icon === 'close' ? 'close' : I18nManager.isRTL ? 'chevron-forward' : 'chevron-back';
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={label} style={{ width: 44, height: 44, borderRadius: 22, borderWidth: 1, borderColor: Palette.border, backgroundColor: Brand.white, alignItems: 'center', justifyContent: 'center' }}>
      <Ionicons name={name} size={icon === 'close' ? 20 : 18} color={Brand.graphite} />
    </Pressable>
  );
}

/**
 * En-tête compact : bouton rond, « Nouvelle réservation » sur une ligne, puis 4 segments nommés (Dates · Voiture · Client · Confirmer).
 * Les segments de l'étape en cours et des précédentes sont orange ; toucher une étape déjà faite y revient.
 */
export function BookingHeader({ step, onLeave, onBack, onGoTo }: { step: BookingStep; onLeave: () => void; onBack: () => void; onGoTo: (step: BookingStep) => void }) {
  const { t } = useLanguage();
  const index = BOOKING_STEPS.indexOf(step);
  return (
    <View style={{ gap: 14, paddingHorizontal: 20, paddingTop: 8 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        {index === 0 ? <RoundButton icon="close" label={t('locations.booking.close')} onPress={onLeave} /> : <RoundButton icon="back" label={t('locations.booking.back')} onPress={onBack} />}
        <HText font="display" weight="bold" size={19} numberOfLines={1} style={{ flex: 1 }} accessibilityRole="header">
          {t('locations.booking.title')}
        </HText>
      </View>
      <View style={{ flexDirection: 'row', gap: 6 }} accessibilityRole="progressbar" accessibilityLabel={t('locations.booking.progress', { current: index + 1, total: BOOKING_STEPS.length })}>
        {BOOKING_STEPS.map((key, i) => {
          const reached = i <= index;
          const done = i < index;
          return (
            <Pressable key={key} disabled={!done} onPress={() => onGoTo(key)} accessibilityRole="button" accessibilityLabel={t(`locations.booking.steps.${key}`)} accessibilityState={{ disabled: !done, selected: i === index }} style={{ flex: 1, gap: 6, minHeight: 28 }}>
              <View style={{ height: 4, borderRadius: 2, backgroundColor: reached ? Brand.orange : Palette.border }} />
              <HText weight={i === index ? 'bold' : 'semibold'} size={11} color={i === index ? Palette.textPrimary : Palette.textSecondary} numberOfLines={1}>
                {t(`locations.booking.steps.${key}`)}
              </HText>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

/** Rappel des choix précédents : puces blanches ; un toucher ramène à l'étape concernée sans rien perdre. */
export function RecapChips({ chips }: { chips: { key: string; label: string; onPress: () => void }[] }) {
  if (chips.length === 0) return null;
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingHorizontal: 20, paddingVertical: 2 }} style={{ flexGrow: 0, minHeight: 48 }}>
      {chips.map((chip) => (
        <Pressable key={chip.key} onPress={chip.onPress} accessibilityRole="button" accessibilityLabel={chip.label} style={{ minHeight: 44, justifyContent: 'center' }}>
          <View style={{ height: 36, borderRadius: 18, borderWidth: 1, borderColor: Palette.border, backgroundColor: Brand.white, paddingHorizontal: 12, justifyContent: 'center' }}>
            <HText weight="semibold" size={13} numberOfLines={1}>
              {chip.label}
            </HText>
          </View>
        </Pressable>
      ))}
    </ScrollView>
  );
}

/** Puce de choix (raccourcis de dates, heures, catégories) : graphite quand elle est choisie, blanche sinon. */
export function ChoiceChip({ label, selected, onPress, height = 40 }: { label: string; selected: boolean; onPress: () => void; height?: number }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ selected }} style={{ minHeight: 44, justifyContent: 'center' }}>
      <View style={{ height, borderRadius: height / 2, paddingHorizontal: 16, justifyContent: 'center', backgroundColor: selected ? Brand.graphite : Brand.white, borderWidth: 1, borderColor: selected ? Brand.graphite : Palette.border }}>
        <HText weight="semibold" size={13} color={selected ? Brand.white : Palette.textPrimary}>
          {label}
        </HText>
      </View>
    </Pressable>
  );
}

export function ChipRow({ children }: { children: ReactNode }) {
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingHorizontal: 20 }} style={{ flexGrow: 0, marginHorizontal: -20 }}>
      {children}
    </ScrollView>
  );
}

/**
 * Barre graphite flottante du bas (étapes 1 à 3) : le résumé du choix à gauche, « Continuer » à droite. Désactivé tant que l'étape
 * n'est pas complète, avec la raison en sous-titre.
 */
export function BookingBar({ title, subtitle, dot, actionLabel, onAction, disabled, disabledReason }: { title: string; subtitle?: string; dot?: 'ok' | 'none'; actionLabel: string; onAction: () => void; disabled?: boolean; disabledReason?: string }) {
  const insets = useSafeAreaInsets();
  return (
    <View style={[{ position: 'absolute', start: 16, end: 16, bottom: Math.max(insets.bottom, 12) + 8, backgroundColor: Brand.graphite, borderRadius: 24, padding: 12, flexDirection: 'row', alignItems: 'center', gap: 10 }, Shadows.raised]}>
      <View style={{ flex: 1, minWidth: 0, gap: 2, paddingStart: 6 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          {dot ? <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: dot === 'ok' ? Brand.successOnDark : Brand.errorOnDark }} /> : null}
          <HText weight="semibold" size={14} color={Brand.white} numberOfLines={1} style={{ flexShrink: 1 }}>
            {title}
          </HText>
        </View>
        {disabled && disabledReason ? (
          <HText size={12} color={Brand.warningOnDark} numberOfLines={2}>
            {disabledReason}
          </HText>
        ) : subtitle ? (
          <HText size={12} color={Brand.mutedOnDark} numberOfLines={1}>
            {subtitle}
          </HText>
        ) : null}
      </View>
      <Pressable
        onPress={() => {
          if (!disabled) onAction();
        }}
        accessibilityRole="button"
        accessibilityLabel={actionLabel}
        accessibilityState={{ disabled: !!disabled }}
        style={({ pressed }) => ({ height: 52, borderRadius: 26, paddingStart: 20, paddingEnd: 8, flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: pressed && !disabled ? Brand.orange : Brand.orangeLight, opacity: disabled ? 0.45 : 1 })}
      >
        <HText weight="bold" size={15} color={Brand.white} numberOfLines={1}>
          {actionLabel}
        </HText>
        <View style={{ width: 36, height: 36, borderRadius: 18, backgroundColor: 'rgba(255,255,255,0.28)', alignItems: 'center', justifyContent: 'center' }}>
          <Ionicons name={I18nManager.isRTL ? 'arrow-back' : 'arrow-forward'} size={18} color={Brand.white} />
        </View>
      </Pressable>
    </View>
  );
}

/** Carte blanche à bordure fine (sans ombre). */
export function WhiteCard({ children, padding = 14 }: { children: ReactNode; padding?: number }) {
  return <View style={{ backgroundColor: Brand.white, borderWidth: 1, borderColor: Palette.border, borderRadius: 22, padding }}>{children}</View>;
}

export function SmallLabel({ children }: { children: string }) {
  return (
    <HText weight="semibold" size={13} color={Palette.textPrimary}>
      {children}
    </HText>
  );
}

/** Champ de recherche arrondi (48 px) : bordure orange et halo quand il est actif. */
export function SearchBox({ value, onChangeText, placeholder, active = false, autoFocus = false }: { value: string; onChangeText: (value: string) => void; placeholder: string; active?: boolean; autoFocus?: boolean }) {
  const { language } = useLanguage();
  return (
    <View style={{ height: 52, borderRadius: 16, backgroundColor: Brand.white, flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 14, borderWidth: active ? 1.5 : 1, borderColor: active ? Brand.orange : Palette.border }}>
      <Ionicons name="search" size={16} color={active ? Brand.orange : Palette.textSecondary} />
      <TextInput
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor={Palette.textMuted}
        accessibilityLabel={placeholder}
        autoFocus={autoFocus}
        autoCorrect={false}
        style={{ flex: 1, minWidth: 0, fontSize: 15, color: Palette.textPrimary, fontFamily: homeTextFont(language, 'medium'), textAlign: I18nManager.isRTL ? 'right' : 'left', paddingVertical: 0 }}
      />
    </View>
  );
}

/**
 * Plaque marocaine compacte (22 px) pour les listes et le ticket : toujours « numéro | lettre | région », jamais inversée en arabe
 * (cadre forcé de gauche à droite). Reprend les règles de découpage de la plaque en grand (`PlateDisplay`), qui n'a pas de petite taille.
 */
export function CompactPlate({ plate }: { plate: string }) {
  const frame = { direction: 'ltr' as const, flexDirection: 'row' as const, alignItems: 'center' as const, alignSelf: 'flex-start' as const, height: 22, borderRadius: 6, borderWidth: 1.5, borderColor: Brand.graphite, backgroundColor: Brand.white, overflow: 'hidden' as const };
  if (plateKind(plate) !== 'moroccan') {
    return (
      <View style={frame} accessible accessibilityLabel={plate}>
        <HText weight="bold" size={12} style={{ paddingHorizontal: 6 }}>
          {plate ? isolatePlate(plate) : '—'}
        </HText>
      </View>
    );
  }
  const parts = splitPlate(plate);
  const bar = <View style={{ width: 1.5, alignSelf: 'stretch', backgroundColor: Brand.graphite }} />;
  return (
    <View style={frame} accessible accessibilityLabel={`${parts.number} ${parts.letter} ${parts.region}`}>
      <HText weight="bold" size={12} style={{ paddingHorizontal: 6 }}>
        {parts.number}
      </HText>
      {bar}
      <HText style={{ fontFamily: HomeFonts.arabic.bold, fontSize: 12, lineHeight: 16, paddingHorizontal: 6 }}>{parts.letter}</HText>
      {bar}
      <HText weight="bold" size={12} style={{ paddingHorizontal: 6 }}>
        {parts.region}
      </HText>
    </View>
  );
}
