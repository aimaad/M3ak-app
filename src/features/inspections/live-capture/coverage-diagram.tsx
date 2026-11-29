// Schéma de la voiture vue du dessus : une pastille par côté (vert = pris, orange = en cours d'analyse, vide = à prendre).
// Toucher une pastille permet de reprendre ce côté. Positions PHYSIQUES (haut = avant de la voiture), donc identiques en français et en arabe.
import { Pressable, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';

import type { LiveAngle } from './angles';
import { OUTLINE_COLORS } from './guidance';

/** Position de chaque pastille en % du schéma (voiture vue du dessus, avant en haut). */
export const PAD_POSITIONS: Record<LiveAngle, { x: number; y: number }> = {
  avant: { x: 50, y: 8 },
  avant_droit: { x: 86, y: 20 },
  lateral_droit: { x: 92, y: 50 },
  arriere_droit: { x: 86, y: 80 },
  arriere: { x: 50, y: 92 },
  arriere_gauche: { x: 14, y: 80 },
  lateral_gauche: { x: 8, y: 50 },
  avant_gauche: { x: 14, y: 20 },
};

export type PadState = 'covered' | 'provisional' | 'missing';
export const padState = <T extends string>(id: T, covered: readonly T[], provisional: readonly T[]): PadState => (covered.includes(id) ? 'covered' : provisional.includes(id) ? 'provisional' : 'missing');

type Props<T extends string> = {
  /** Position de chaque pastille (voiture vue du dessus) : les 8 côtés du tour, ou les 4 roues. */
  positions: Record<T, { x: number; y: number }>;
  covered: readonly T[];
  provisional: readonly T[];
  /** Pastille mise en avant (celle qu'on photographie maintenant). */
  current?: T | null;
  size?: number;
  label: (id: T, state: PadState) => string;
  onPick?: (id: T) => void;
};

export function CoverageDiagram<T extends string>({ positions, covered, provisional, current = null, size = 112, label, onPick }: Props<T>) {
  const pad = 22;
  return (
    <View style={{ width: size, height: size }}>
      <View style={{ position: 'absolute', left: size * 0.32, top: size * 0.16, width: size * 0.36, height: size * 0.68, borderRadius: size * 0.1, borderWidth: 2, borderColor: 'rgba(255,255,255,0.45)', backgroundColor: 'rgba(255,255,255,0.06)' }} />
      <View style={{ position: 'absolute', left: size * 0.4, top: size * 0.26, width: size * 0.2, height: size * 0.18, borderRadius: 4, borderWidth: 1.5, borderColor: 'rgba(255,255,255,0.35)' }} />
      {(Object.keys(positions) as T[]).map((angle) => {
        const state = padState(angle, covered, provisional);
        const { x, y } = positions[angle];
        const color = state === 'covered' ? OUTLINE_COLORS.green : state === 'provisional' ? OUTLINE_COLORS.orange : 'rgba(255,255,255,0.55)';
        return (
          <Pressable
            key={angle}
            accessibilityRole="button"
            accessibilityLabel={label(angle, state)}
            disabled={!onPick}
            hitSlop={6}
            onPress={() => onPick?.(angle)}
            style={{ position: 'absolute', left: (size * x) / 100 - pad / 2, top: (size * y) / 100 - pad / 2, width: pad, height: pad, borderRadius: pad / 2, borderWidth: current === angle ? 4 : 2, borderColor: current === angle ? '#FFFFFF' : color, backgroundColor: state === 'missing' ? 'transparent' : color, alignItems: 'center', justifyContent: 'center' }}
          >
            {state === 'covered' ? <ThemedText style={{ color: '#0B0D0E', fontSize: 12, lineHeight: 14, fontWeight: '700' }}>✓</ThemedText> : null}
          </Pressable>
        );
      })}
    </View>
  );
}
