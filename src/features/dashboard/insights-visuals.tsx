import { View } from 'react-native';
import Svg, { Circle } from 'react-native-svg';

import { HText } from './home-ui';

/** Anneau de pourcentage (0–100) : l'arc est vide à 0 %, plein à 100 %. */
export function Ring({ pct, size = 112, stroke = 12, color = '#EC7A45', track = 'rgba(255,255,255,0.14)', children }: { pct: number; size?: number; stroke?: number; color?: string; track?: string; children?: React.ReactNode }) {
  const value = Math.max(0, Math.min(100, pct));
  const radius = (size - stroke) / 2;
  const length = 2 * Math.PI * radius;
  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
      <Svg width={size} height={size} style={{ position: 'absolute', transform: [{ rotate: '-90deg' }] }}>
        <Circle cx={size / 2} cy={size / 2} r={radius} stroke={track} strokeWidth={stroke} fill="none" />
        {value > 0 ? <Circle cx={size / 2} cy={size / 2} r={radius} stroke={color} strokeWidth={stroke} strokeLinecap="round" strokeDasharray={`${(length * value) / 100} ${length}`} fill="none" /> : null}
      </Svg>
      {children}
    </View>
  );
}

/** Barres verticales (une par point) : la plus haute vaut 100 % de la hauteur ; une valeur nulle n'a pas de barre. */
export function MiniBars({ values, height = 84, highlightLast = true }: { values: number[]; height?: number; highlightLast?: boolean }) {
  const max = Math.max(0, ...values);
  return (
    <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 6, height }}>
      {values.map((v, i) => {
        const last = highlightLast && i === values.length - 1;
        return (
          <View key={i} style={{ flex: 1, height, justifyContent: 'flex-end' }}>
            {v > 0 && max > 0 ? <View style={{ height: Math.max(4, (v / max) * height), borderRadius: 6, backgroundColor: last ? '#CA531D' : '#212528' }} /> : <View style={{ height: 3, borderRadius: 2, backgroundColor: '#E4E4E1' }} />}
          </View>
        );
      })}
    </View>
  );
}

/** Pastille « chiffre + libellé » pour la grille de chiffres clés. */
export function BigStat({ value, label, accent = false }: { value: string; label: string; accent?: boolean }) {
  return (
    <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
      <HText font="display" weight="bold" size={24} color={accent ? '#EC7A45' : '#FFFFFF'} numberOfLines={1} adjustsFontSizeToFit>{value}</HText>
      <HText size={11} color="rgba(255,255,255,0.7)" numberOfLines={2}>{label}</HText>
    </View>
  );
}
