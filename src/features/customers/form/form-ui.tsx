import DateTimePicker from '@react-native-community/datetimepicker';
import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import { Alert, Image, Modal, Platform, Pressable, TextInput, View } from 'react-native';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';

import { Brand, Palette } from '@/constants/theme';
import { HText } from '@/features/dashboard/home-ui';
import { useLanguage } from '@/i18n/use-language';

import { parseDateInput } from '../documents';
import { MONO } from '../list/list-ui';
import { LICENCE_CATEGORIES, parseCategories, toggleCategory } from './categories';
import { pickDocumentPhoto } from './pick-photo';

export const INK = '#212528';
const ORANGE = '#EC7A45';
const FIELD_BG = '#F4F4F2';

const frDate = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`;

/** Champ rempli, étiquette au-dessus (astérisque orange si obligatoire), message d'erreur / de vérification dessous. */
export function Field({ label, required, value, onChangeText, placeholder, error, warning, keyboardType, autoCapitalize, mono, multiline, prefix, flex, secure }: {
  secure?: boolean; label: string; required?: boolean; value: string; onChangeText: (v: string) => void; placeholder?: string; error?: string; warning?: string;
  keyboardType?: 'default' | 'phone-pad' | 'email-address' | 'numbers-and-punctuation'; autoCapitalize?: 'none' | 'characters' | 'words'; mono?: boolean; multiline?: boolean; prefix?: string; flex?: boolean;
}) {
  return (
    <View style={{ gap: 6, flex: flex ? 1 : undefined, minWidth: 0 }}>
      <HText weight="bold" size={12} color={Brand.graphite}>{label}{required ? <HText weight="bold" size={12} color="#CA531D">{' *'}</HText> : null}</HText>
      <View style={{ flexDirection: 'row', alignItems: 'center', minHeight: 52, borderRadius: 16, backgroundColor: FIELD_BG, borderWidth: error ? 1.5 : 0, borderColor: '#CA531D', paddingHorizontal: 14, gap: 10 }}>
        {prefix ? <View style={{ borderRadius: 10, backgroundColor: Brand.white, paddingHorizontal: 10, paddingVertical: 6 }}><HText weight="bold" size={13} color={Brand.graphite}>{prefix}</HText></View> : null}
        <TextInput secureTextEntry={secure} value={value} onChangeText={onChangeText} placeholder={placeholder} placeholderTextColor={Palette.textSecondary} keyboardType={keyboardType} autoCapitalize={autoCapitalize} multiline={multiline}
          style={{ flex: 1, fontSize: 15, color: Palette.textPrimary, paddingVertical: 12, minHeight: multiline ? 70 : undefined, textAlignVertical: multiline ? 'top' : 'center', fontFamily: mono ? MONO : undefined }} />
      </View>
      {error ? <HText size={12} color="#A8431A">{error}</HText> : warning ? <HText size={12} color="#A8431A">{warning}</HText> : null}
    </View>
  );
}

/** Sélecteur de date (icône calendrier). Affiche jj/mm/aaaa, enregistre AAAA-MM-JJ (format accepté par la validation existante). Sur le web : saisie libre. */
export function DateField({ label, required, value, onChange, error, warning, placeholder, flex }: {
  label: string; required?: boolean; value: string; onChange: (v: string) => void; error?: string; warning?: string; placeholder: string; flex?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const iso = parseDateInput(value);
  const shown = iso ? frDate(iso) : value;
  if (Platform.OS === 'web') return <Field label={label} required={required} value={value} onChangeText={onChange} placeholder={placeholder} error={error} warning={warning} flex={flex} />;
  const date = iso ? new Date(`${iso}T12:00:00`) : new Date();
  const pick = (d: Date | undefined) => {
    if (d) onChange(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`);
  };
  return (
    <View style={{ gap: 6, flex: flex ? 1 : undefined, minWidth: 0 }}>
      <HText weight="bold" size={12} color={Brand.graphite}>{label}{required ? <HText weight="bold" size={12} color="#CA531D">{' *'}</HText> : null}</HText>
      <Pressable onPress={() => setOpen(true)} accessibilityRole="button" accessibilityLabel={label} style={{ flexDirection: 'row', alignItems: 'center', minHeight: 52, borderRadius: 16, backgroundColor: FIELD_BG, borderWidth: error ? 1.5 : 0, borderColor: '#CA531D', paddingHorizontal: 14, gap: 8 }}>
        <HText size={15} color={shown ? Palette.textPrimary : Palette.textSecondary} style={{ flex: 1 }}>{shown || placeholder}</HText>
        <Ionicons name="calendar-outline" size={18} color={Palette.textSecondary} />
      </Pressable>
      {error ? <HText size={12} color="#A8431A">{error}</HText> : warning ? <HText size={12} color="#A8431A">{warning}</HText> : null}
      {open && Platform.OS === 'android' ? (
        <DateTimePicker value={date} mode="date" onChange={(e, d) => { setOpen(false); if (e.type === 'set') pick(d); }} />
      ) : null}
      {Platform.OS === 'ios' ? (
        <Modal visible={open} transparent animationType="slide" onRequestClose={() => setOpen(false)}>
          <View style={{ flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,0.35)' }}>
            <View style={{ backgroundColor: Brand.white, borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: 16, gap: 8 }}>
              <DateTimePicker value={date} mode="date" display="spinner" onChange={(_, d) => pick(d)} />
              <Pressable onPress={() => setOpen(false)} accessibilityRole="button" style={{ minHeight: 52, borderRadius: 18, backgroundColor: INK, alignItems: 'center', justifyContent: 'center' }}>
                <HText weight="bold" size={15} color={Brand.white}>OK</HText>
              </Pressable>
            </View>
          </View>
        </Modal>
      ) : null}
    </View>
  );
}

/** Particulier / Entreprise : sélecteur segmenté en haut du formulaire. */
export function TypeSegmented({ value, onChange, labels }: { value: 'particulier' | 'entreprise'; onChange: (v: 'particulier' | 'entreprise') => void; labels: Record<'particulier' | 'entreprise', string> }) {
  const items: ['particulier' | 'entreprise', keyof typeof Ionicons.glyphMap][] = [['particulier', 'person-outline'], ['entreprise', 'business-outline']];
  return (
    <View style={{ flexDirection: 'row', borderRadius: 20, backgroundColor: '#E8E8E5', padding: 4 }} accessibilityRole="tablist">
      {items.map(([key, icon]) => {
        const on = value === key;
        return (
          <Pressable key={key} onPress={() => onChange(key)} accessibilityRole="tab" accessibilityState={{ selected: on }} style={{ flex: 1, minHeight: 48, borderRadius: 16, backgroundColor: on ? Brand.white : 'transparent', flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 }}>
            <Ionicons name={icon} size={17} color={on ? Brand.graphite : Palette.textSecondary} />
            <HText weight="bold" size={14} color={on ? Brand.graphite : Palette.textSecondary}>{labels[key]}</HText>
          </Pressable>
        );
      })}
    </View>
  );
}

/** Carte de section : pastille numérotée, titre, sous-titre, badge optionnel ; repliable si `collapsible`. */
export function SectionCard({ index, title, subtitle, badge, collapsible, children }: { index: number; title: string; subtitle?: string; badge?: string; collapsible?: boolean; children: React.ReactNode }) {
  const [open, setOpen] = useState(!collapsible);
  return (
    <View style={{ borderRadius: 26, backgroundColor: Brand.white, borderWidth: 1, borderColor: Palette.border, padding: 16, gap: 14 }}>
      <Pressable disabled={!collapsible} onPress={() => setOpen((o) => !o)} accessibilityRole={collapsible ? 'button' : undefined} accessibilityState={collapsible ? { expanded: open } : undefined} style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <View style={{ width: 30, height: 30, borderRadius: 15, backgroundColor: INK, alignItems: 'center', justifyContent: 'center' }}>
          <HText weight="bold" size={13} color={Brand.white}>{index}</HText>
        </View>
        <View style={{ flex: 1, minWidth: 0 }}>
          <HText font="display" weight="bold" size={17} color={Brand.graphite}>{title}</HText>
          {subtitle ? <HText size={12} color={Palette.textSecondary}>{subtitle}</HText> : null}
        </View>
        {badge ? <View style={{ minWidth: 24, height: 24, borderRadius: 12, paddingHorizontal: 7, backgroundColor: '#FFF3EB', alignItems: 'center', justifyContent: 'center' }}><HText weight="bold" size={12} color="#A8431A">{badge}</HText></View> : null}
        {collapsible ? <View style={{ width: 34, height: 34, borderRadius: 17, backgroundColor: '#F0F0EE', alignItems: 'center', justifyContent: 'center' }}><Ionicons name={open ? 'chevron-up' : 'chevron-down'} size={16} color={Brand.graphite} /></View> : null}
      </Pressable>
      {open ? <View style={{ gap: 14 }}>{children}</View> : null}
    </View>
  );
}

/** Une face d'un document : carte sombre au format carte (1,58), coins orange en viseur ; toucher = caméra ou galerie. */
export function PhotoCard({ label, uri, onPick }: { label: string; uri: string | null; onPick: (uri: string) => void }) {
  const { t } = useLanguage();
  const choose = () => Alert.alert(label, undefined, [
    { text: t('common.camera'), onPress: () => void pickDocumentPhoto('camera').then((u) => u && onPick(u)) },
    { text: t('common.gallery'), onPress: () => void pickDocumentPhoto('library').then((u) => u && onPick(u)) },
    { text: t('common.cancel'), style: 'cancel' },
  ]);
  const corner = (pos: object) => <View style={[{ position: 'absolute', width: 18, height: 18, borderColor: ORANGE, borderWidth: 2.5 }, pos]} />;
  return (
    <Pressable onPress={choose} accessibilityRole="button" accessibilityLabel={label} style={{ flex: 1, aspectRatio: 1.58, borderRadius: 16, backgroundColor: INK, overflow: 'hidden', alignItems: 'center', justifyContent: 'center', gap: 6 }}>
      {uri ? <Image source={{ uri }} resizeMode="cover" style={{ position: 'absolute', width: '100%', height: '100%' }} /> : null}
      <View style={{ position: 'absolute', top: 8, left: 8, right: 8, bottom: 8 }}>
        {corner({ top: 0, left: 0, borderRightWidth: 0, borderBottomWidth: 0 })}
        {corner({ top: 0, right: 0, borderLeftWidth: 0, borderBottomWidth: 0 })}
        {corner({ bottom: 0, left: 0, borderRightWidth: 0, borderTopWidth: 0 })}
        {corner({ bottom: 0, right: 0, borderLeftWidth: 0, borderTopWidth: 0 })}
      </View>
      {uri ? (
        <View style={{ position: 'absolute', right: 12, bottom: 12, width: 24, height: 24, borderRadius: 12, backgroundColor: ORANGE, alignItems: 'center', justifyContent: 'center' }}><Ionicons name="checkmark" size={15} color={Brand.white} /></View>
      ) : (
        <>
          <Ionicons name="camera-outline" size={22} color="rgba(255,255,255,0.7)" />
          <HText weight="bold" size={12} color={Brand.white} style={{ letterSpacing: 1 }}>{label.toUpperCase()}</HText>
        </>
      )}
    </Pressable>
  );
}

/** Ligne de cases à cocher A, B, C, D, E, EB (permis uniquement). */
export function CategoryToggles({ value, onChange, label }: { value: string; onChange: (v: string) => void; label: string }) {
  const selected = parseCategories(value);
  return (
    <View style={{ gap: 6 }}>
      <HText weight="bold" size={12} color={Brand.graphite}>{label}</HText>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        {LICENCE_CATEGORIES.map((c) => {
          const on = selected.includes(c);
          return (
            <Pressable key={c} onPress={() => onChange(toggleCategory(value, c))} accessibilityRole="checkbox" accessibilityState={{ checked: on }} accessibilityLabel={c} style={{ flex: 1, minHeight: 46, borderRadius: 12, backgroundColor: on ? INK : FIELD_BG, alignItems: 'center', justifyContent: 'center' }}>
              <HText weight="bold" size={14} color={on ? Brand.white : Palette.textSecondary}>{c}</HText>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

/** Fenêtre du bas : choix du type de document à ajouter. */
export function TypeSheet({ visible, title, options, onPick, onClose }: { visible: boolean; title: string; options: { key: string; label: string }[]; onPick: (key: string) => void; onClose: () => void }) {
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable style={{ flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,0.35)' }} onPress={onClose} accessibilityLabel={title}>
        <Pressable onPress={() => undefined} style={{ backgroundColor: Brand.white, borderTopLeftRadius: 28, borderTopRightRadius: 28, padding: 20, paddingBottom: 32, gap: 8 }}>
          <HText font="display" weight="bold" size={18} color={Brand.graphite}>{title}</HText>
          {options.map((o) => (
            <Pressable key={o.key} onPress={() => onPick(o.key)} accessibilityRole="button" style={{ minHeight: 54, borderRadius: 16, backgroundColor: FIELD_BG, paddingHorizontal: 16, justifyContent: 'center' }}>
              <HText weight="bold" size={15} color={Brand.graphite}>{o.label}</HText>
            </Pressable>
          ))}
        </Pressable>
      </Pressable>
    </Modal>
  );
}

/** Bouton « Enregistrer » fixé en bas, avec un fondu au-dessus. */
export function StickySave({ label, loading, disabled, onPress }: { label: string; loading: boolean; disabled: boolean; onPress: () => void }) {
  return (
    <View style={{ position: 'absolute', left: 0, right: 0, bottom: 0 }} pointerEvents="box-none">
      <Svg width="100%" height={28} style={{ marginBottom: -1 }} pointerEvents="none">
        <Defs><LinearGradient id="sf" x1="0" y1="0" x2="0" y2="1"><Stop offset="0" stopColor="#F2F2F0" stopOpacity={0} /><Stop offset="1" stopColor="#F2F2F0" stopOpacity={1} /></LinearGradient></Defs>
        <Rect x="0" y="0" width="100%" height="28" fill="url(#sf)" />
      </Svg>
      <View style={{ backgroundColor: '#F2F2F0', paddingHorizontal: 20, paddingBottom: 20 }}>
        <Pressable onPress={onPress} disabled={disabled} accessibilityRole="button" accessibilityState={{ disabled, busy: loading }} style={{ minHeight: 58, borderRadius: 22, backgroundColor: INK, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10, opacity: disabled ? 0.6 : 1 }}>
          <Ionicons name={loading ? 'hourglass-outline' : 'checkmark'} size={20} color={ORANGE} />
          <HText weight="bold" size={16} color={Brand.white}>{label}</HText>
        </Pressable>
      </View>
    </View>
  );
}
