import { Ionicons } from '@expo/vector-icons';
import { Pressable, View } from 'react-native';

import { Brand, Palette } from '@/constants/theme';
import { HText, MicroLabel } from '@/features/dashboard/home-ui';
import { useLanguage } from '@/i18n/use-language';

const INK = '#212528';
const ORANGE = '#EC7A45';

export function ReportsHeader({ onBack }: { onBack: () => void }) {
  const { t } = useLanguage();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 20, paddingTop: 10, paddingBottom: 14 }}>
      <Pressable onPress={onBack} accessibilityRole="button" accessibilityLabel={t('common.back')} style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: Brand.white, borderWidth: 1, borderColor: Palette.border, alignItems: 'center', justifyContent: 'center' }}>
        <Ionicons name="chevron-back" size={20} color={Brand.graphite} />
      </Pressable>
      <View style={{ flex: 1, minWidth: 0 }}>
        <HText font="display" weight="bold" size={26} color={Brand.graphite} numberOfLines={1}>{t('rapports.title')}</HText>
        <HText size={13} color={Palette.textSecondary}>{t('rapports.subtitle')}</HText>
      </View>
    </View>
  );
}

/** Commutateur à pastilles (rubriques) : la rubrique choisie est noire. */
export function Segmented<K extends string>({ items, value, onChange, label }: { items: { key: K; label: string }[]; value: K; onChange: (k: K) => void; label: string }) {
  return (
    <View accessibilityRole="tablist" accessibilityLabel={label} style={{ marginHorizontal: 20, flexDirection: 'row', padding: 4, borderRadius: 26, backgroundColor: Brand.white, borderWidth: 1, borderColor: Palette.border }}>
      {items.map((item) => {
        const on = item.key === value;
        return (
          <Pressable key={item.key} onPress={() => onChange(item.key)} accessibilityRole="tab" accessibilityState={{ selected: on }} style={{ flex: 1, minHeight: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: on ? INK : 'transparent' }}>
            <HText weight="bold" size={13} color={on ? Brand.white : Palette.textSecondary} numberOfLines={1}>{item.label}</HText>
          </Pressable>
        );
      })}
    </View>
  );
}

/** Choix de la période : trois pastilles. */
export function PeriodPills<K extends string>({ items, value, onChange }: { items: { key: K; label: string }[]; value: K; onChange: (k: K) => void }) {
  return (
    <View style={{ flexDirection: 'row', gap: 8, paddingHorizontal: 20 }}>
      {items.map((item) => {
        const on = item.key === value;
        return (
          <Pressable key={item.key} onPress={() => onChange(item.key)} accessibilityRole="button" accessibilityState={{ selected: on }} style={{ minHeight: 44, justifyContent: 'center' }}>
            <View style={{ height: 36, borderRadius: 18, paddingHorizontal: 16, justifyContent: 'center', backgroundColor: on ? INK : Brand.white, borderWidth: 1, borderColor: on ? INK : Palette.border }}>
              <HText weight="bold" size={13} color={on ? Brand.white : Brand.graphite}>{item.label}</HText>
            </View>
          </Pressable>
        );
      })}
    </View>
  );
}

/** Grand chiffre de la rubrique (bande sombre) : titre, montant en orange, comparaison avec la période d'avant. */
export function HeroNumber({ label, value, unit, note }: { label: string; value: string; unit?: string; note: string }) {
  return (
    <View style={{ marginHorizontal: 20, borderRadius: 26, backgroundColor: INK, padding: 20, gap: 6 }}>
      <MicroLabel color="rgba(255,255,255,0.7)" size={11} track={0.14}>{label}</MicroLabel>
      <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 8 }}>
        <HText font="display" weight="bold" size={36} color={ORANGE} numberOfLines={1} adjustsFontSizeToFit>{value}</HText>
        {unit ? <HText weight="bold" size={14} color="rgba(255,255,255,0.7)">{unit}</HText> : null}
      </View>
      <HText size={13} color="rgba(255,255,255,0.75)">{note}</HText>
    </View>
  );
}

export function BlockTitle({ children }: { children: string }) {
  return <HText font="display" weight="bold" size={19} color={Brand.graphite} style={{ paddingHorizontal: 24 }}>{children}</HText>;
}

export type StatRow = { icon: keyof typeof Ionicons.glyphMap; label: string; value: string; hint?: string; accent?: boolean; onPress?: () => void };

/** Une carte, une ligne par chiffre : pastille d'icône, intitulé (+ explication), valeur à droite. */
export function StatList({ rows }: { rows: StatRow[] }) {
  return (
    <View style={{ marginHorizontal: 20, borderRadius: 24, backgroundColor: Brand.white, borderWidth: 1, borderColor: Palette.border, overflow: 'hidden' }}>
      {rows.map((r, i) => {
        const body = (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 64, paddingHorizontal: 14, paddingVertical: 10, borderBottomWidth: i === rows.length - 1 ? 0 : 1, borderBottomColor: '#EEEEEC' }}>
            <View style={{ width: 40, height: 40, borderRadius: 13, backgroundColor: r.accent ? '#FFF3EB' : '#F0F0EE', alignItems: 'center', justifyContent: 'center' }}>
              <Ionicons name={r.icon} size={19} color={r.accent ? '#CA531D' : Palette.textSecondary} />
            </View>
            <View style={{ flex: 1, minWidth: 0 }}>
              <HText weight="bold" size={14} color={Brand.graphite}>{r.label}</HText>
              {r.hint ? <HText size={12} color={Palette.textSecondary}>{r.hint}</HText> : null}
            </View>
            <HText font="display" weight="bold" size={18} color={r.accent ? '#A8431A' : Brand.graphite}>{r.value}</HText>
            {r.onPress ? <Ionicons name="chevron-forward" size={16} color={Palette.textMuted} /> : null}
          </View>
        );
        return r.onPress ? <Pressable key={r.label} onPress={r.onPress} accessibilityRole="button">{body}</Pressable> : <View key={r.label}>{body}</View>;
      })}
    </View>
  );
}

export type VehicleLine = { id: string; label: string; pct: number; right?: string };

/** Liste de véhicules avec une barre d'occupation. */
export function VehicleBars({ lines, empty }: { lines: VehicleLine[]; empty: string }) {
  if (lines.length === 0) {
    return (
      <View style={{ marginHorizontal: 20, borderRadius: 20, borderWidth: 1.5, borderStyle: 'dashed', borderColor: '#C9C9C6', padding: 16, alignItems: 'center' }}>
        <HText size={13} color={Palette.textSecondary}>{empty}</HText>
      </View>
    );
  }
  return (
    <View style={{ marginHorizontal: 20, borderRadius: 24, backgroundColor: Brand.white, borderWidth: 1, borderColor: Palette.border, overflow: 'hidden' }}>
      {lines.map((l, i) => (
        <View key={l.id} style={{ padding: 14, gap: 6, borderBottomWidth: i === lines.length - 1 ? 0 : 1, borderBottomColor: '#EEEEEC' }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 10 }}>
            <HText weight="bold" size={14} color={Brand.graphite} numberOfLines={1} style={{ flex: 1 }}>{l.label}</HText>
            {l.right ? <HText weight="bold" size={13} color={Brand.graphite}>{l.right}</HText> : null}
          </View>
          <View style={{ height: 6, borderRadius: 3, backgroundColor: '#ECECEA', overflow: 'hidden' }}>
            <View style={{ width: `${Math.max(2, Math.min(100, l.pct))}%`, height: 6, backgroundColor: INK }} />
          </View>
          <HText size={11} color={Palette.textSecondary}>{`${l.pct} %`}</HText>
        </View>
      ))}
    </View>
  );
}
