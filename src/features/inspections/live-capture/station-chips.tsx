// Pastilles pour choisir la vue à photographier (intérieur) : vert = prise, orange = en analyse, vide = à prendre ; blanc épais = celle en cours.
import { Pressable, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';

import { OUTLINE_COLORS } from './guidance';

type Props = {
  items: readonly string[];
  covered: readonly string[];
  provisional: readonly string[];
  current: string | null;
  nameOf: (item: string) => string;
  stateLabel: (item: string, state: 'covered' | 'provisional' | 'missing') => string;
  onPick: (item: string) => void;
  width?: number;
};

export function StationChips({ items, covered, provisional, current, nameOf, stateLabel, onPick, width = 150 }: Props) {
  return (
    <View style={{ width, gap: 6 }}>
      {items.map((item) => {
        const state = covered.includes(item) ? 'covered' : provisional.includes(item) ? 'provisional' : 'missing';
        const color = state === 'covered' ? OUTLINE_COLORS.green : state === 'provisional' ? OUTLINE_COLORS.orange : 'rgba(255,255,255,0.55)';
        return (
          <Pressable key={item} accessibilityRole="button" accessibilityLabel={stateLabel(item, state)} hitSlop={4} onPress={() => onPick(item)} style={{ flexDirection: 'row', alignItems: 'center', gap: 8, borderWidth: current === item ? 3 : 1.5, borderColor: current === item ? '#FFFFFF' : color, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 5 }}>
            <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: state === 'missing' ? 'transparent' : color, borderWidth: 1.5, borderColor: color }} />
            <ThemedText type="small" style={{ color: '#fff' }} numberOfLines={1}>{nameOf(item)}</ThemedText>
          </Pressable>
        );
      })}
    </View>
  );
}
