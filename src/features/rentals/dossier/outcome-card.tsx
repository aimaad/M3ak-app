import { Ionicons } from '@expo/vector-icons';
import { Pressable, View } from 'react-native';

import { Brand, Palette } from '@/constants/theme';
import { HText, MicroLabel } from '@/features/dashboard/home-ui';

/** Location terminée ou annulée : un petit bilan (lignes déjà écrites) et un seul bouton pour reprendre une location avec le même client. */
export function OutcomeCard({ title, rows, ctaLabel, ctaNote, onCta }: { title: string; rows: string[]; ctaLabel: string; ctaNote: string; onCta: (() => void) | null }) {
  return (
    <View style={{ borderRadius: 24, backgroundColor: Palette.card, borderWidth: 1, borderColor: Palette.border, padding: 16, gap: 12 }}>
      <MicroLabel color={Palette.textSecondary} size={11} track={0.14}>{title}</MicroLabel>
      <View style={{ gap: 8 }}>
        {rows.map((row) => (
          <View key={row} style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
            <Ionicons name="checkmark-circle-outline" size={18} color={Palette.textSecondary} />
            <HText size={14} style={{ flex: 1, flexShrink: 1 }}>{row}</HText>
          </View>
        ))}
      </View>
      {onCta ? (
        <View style={{ gap: 6 }}>
          <Pressable onPress={onCta} accessibilityRole="button" style={{ minHeight: 54, borderRadius: 18, backgroundColor: Brand.graphite, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 16, paddingVertical: 10 }}>
            <HText weight="bold" size={15} color={Brand.white} style={{ textAlign: 'center' }}>{ctaLabel}</HText>
          </Pressable>
          <HText size={12} color={Palette.textSecondary} style={{ textAlign: 'center' }}>{ctaNote}</HText>
        </View>
      ) : null}
    </View>
  );
}
