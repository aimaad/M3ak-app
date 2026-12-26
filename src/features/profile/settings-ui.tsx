import { Ionicons } from '@expo/vector-icons';
import type { ReactNode } from 'react';
import { Pressable, Switch, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ThemedView } from '@/components/themed-view';
import { Brand, Palette } from '@/constants/theme';
import { HText } from '@/features/dashboard/home-ui';

import { PageHeader } from './profile-ui';

/** Page de réglages : fond gris clair, bouton retour, titre ; le contenu défile dans `children`. */
export function SettingsPage({ title, children }: { title: string; children: ReactNode }) {
  return (
    <ThemedView className="flex-1" style={{ backgroundColor: '#F2F2F0' }}>
      <SafeAreaView className="w-full flex-1" edges={['top', 'left', 'right']}>
        <PageHeader title={title} />
        {children}
      </SafeAreaView>
    </ThemedView>
  );
}

/** Interrupteur : libellé et interrupteur sur la même ligne (aide facultative sous le libellé, en petit). */
export function SwitchRow({ label, hint, value, onChange, disabled, accessibilityLabel }: { label: string; hint?: string; value: boolean; onChange: (next: boolean) => void; disabled?: boolean; accessibilityLabel?: string }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, minHeight: 52, opacity: disabled ? 0.5 : 1 }}>
      <View style={{ flex: 1, minWidth: 0 }}>
        <HText weight="bold" size={14} color={Brand.graphite}>{label}</HText>
        {hint ? <HText size={12} color={Palette.textSecondary}>{hint}</HText> : null}
      </View>
      <Switch value={value} onValueChange={onChange} disabled={disabled} trackColor={{ true: '#CA531D', false: '#D9D9D6' }} thumbColor="#FFFFFF" accessibilityLabel={accessibilityLabel} />
    </View>
  );
}

export const Divider = () => <View style={{ height: 1, backgroundColor: '#EEEEEC' }} />;

/** Pastilles de choix unique : la pastille choisie est noire. */
export function Pills<K extends string>({ options, value, onChange, label }: { options: { key: K; label: string }[]; value: K; onChange: (k: K) => void; label?: string }) {
  return (
    <View style={{ gap: 8 }}>
      {label ? <HText weight="bold" size={12} color={Brand.graphite}>{label}</HText> : null}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {options.map((o) => {
          const on = o.key === value;
          return (
            <Pressable key={o.key} onPress={() => onChange(o.key)} accessibilityRole="radio" accessibilityState={{ selected: on }} style={{ minHeight: 44, borderRadius: 22, paddingHorizontal: 16, justifyContent: 'center', backgroundColor: on ? '#212528' : '#F0F0EE' }}>
              <HText weight="bold" size={13} color={on ? Brand.white : Brand.graphite}>{o.label}</HText>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

/** Choix unique en lignes (titre + courte explication) avec un rond orange pour le choix actif. */
export function RadioRows<K extends string>({ options, value, onChange }: { options: { key: K; label: string; hint?: string }[]; value: K; onChange: (k: K) => void }) {
  return (
    <View>
      {options.map((o, i) => {
        const on = o.key === value;
        return (
          <Pressable key={o.key} onPress={() => onChange(o.key)} accessibilityRole="radio" accessibilityState={{ selected: on }} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 56, paddingVertical: 8, borderBottomWidth: i === options.length - 1 ? 0 : 1, borderBottomColor: '#EEEEEC' }}>
            <View style={{ width: 22, height: 22, borderRadius: 11, borderWidth: 2, borderColor: on ? '#CA531D' : '#C9C9C6', alignItems: 'center', justifyContent: 'center' }}>
              {on ? <View style={{ width: 11, height: 11, borderRadius: 6, backgroundColor: '#CA531D' }} /> : null}
            </View>
            <View style={{ flex: 1, minWidth: 0 }}>
              <HText weight="bold" size={14} color={Brand.graphite}>{o.label}</HText>
              {o.hint ? <HText size={12} color={Palette.textSecondary}>{o.hint}</HText> : null}
            </View>
          </Pressable>
        );
      })}
    </View>
  );
}

/** Ligne d'information courte, avec une petite icône. */
export function Note({ children, tone = 'grey' }: { children: string; tone?: 'grey' | 'orange' }) {
  const color = tone === 'orange' ? '#A8431A' : Palette.textSecondary;
  return (
    <View style={{ flexDirection: 'row', gap: 8, paddingHorizontal: 4 }}>
      <Ionicons name="information-circle-outline" size={16} color={color} style={{ marginTop: 1 }} />
      <HText size={12} color={color} style={{ flex: 1 }}>{children}</HText>
    </View>
  );
}

export function SavedLine({ children }: { children: string }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
      <Ionicons name="checkmark-circle" size={16} color="#212528" />
      <HText weight="bold" size={13} color="#212528">{children}</HText>
    </View>
  );
}
