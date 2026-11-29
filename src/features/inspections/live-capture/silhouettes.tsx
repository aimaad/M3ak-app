// Silhouettes guides (contour de la voiture) pour chaque angle du parcours. Dessin simple : il sert à CADRER, pas à reproduire un modèle.
// Vue de face / de dos : symétrique. Trois-quarts et profil : dessinés avec l'avant à droite, retournés quand l'avant doit être à gauche.
import Svg, { G, Path } from 'react-native-svg';

import type { LiveAngle } from './angles';
import type { OutlineColor } from './guidance';

export const OUTLINE_COLORS: Record<OutlineColor, string> = { red: '#FF4D4F', orange: '#FFA940', green: '#3DDC84', white: '#FFFFFF' };

type Shape = { body: string; details: string[]; wheels: [number, number][]; mirror: boolean };

const FRONT_BACK_BODY = 'M34 104 L34 78 Q34 66 46 64 L62 34 Q66 26 76 26 L164 26 Q174 26 178 34 L194 64 Q206 66 206 78 L206 104 Z';
const SIDE_BODY = 'M14 100 L14 86 Q14 77 26 75 L62 69 L84 42 Q88 36 98 36 L158 36 Q168 36 174 44 L194 70 L218 76 Q228 78 228 88 L228 100 Z';
const THREE_QUARTER_BODY = 'M18 102 L18 88 L56 74 L84 44 Q88 38 98 38 L168 34 Q178 34 184 42 L206 66 L226 86 L226 102 Z';

const SHAPES: Record<LiveAngle, Shape> = {
  avant: { body: FRONT_BACK_BODY, details: ['M68 34 L172 34', 'M44 84 L70 84', 'M170 84 L196 84', 'M96 92 L144 92'], wheels: [[44, 108], [196, 108]], mirror: false },
  arriere: { body: FRONT_BACK_BODY, details: ['M72 36 L168 36', 'M42 82 L66 82', 'M174 82 L198 82', 'M104 94 L136 94'], wheels: [[44, 108], [196, 108]], mirror: false },
  lateral_droit: { body: SIDE_BODY, details: ['M90 44 L90 68', 'M130 40 L130 68', 'M166 42 L186 66'], wheels: [[62, 100], [186, 100]], mirror: false },
  lateral_gauche: { body: SIDE_BODY, details: ['M90 44 L90 68', 'M130 40 L130 68', 'M166 42 L186 66'], wheels: [[62, 100], [186, 100]], mirror: true },
  avant_droit: { body: THREE_QUARTER_BODY, details: ['M84 46 L84 72', 'M184 44 L184 94', 'M190 74 L222 88'], wheels: [[58, 102], [196, 104]], mirror: false },
  arriere_gauche: { body: THREE_QUARTER_BODY, details: ['M84 46 L84 72', 'M184 44 L184 94', 'M190 74 L222 88'], wheels: [[58, 102], [196, 104]], mirror: false },
  avant_gauche: { body: THREE_QUARTER_BODY, details: ['M84 46 L84 72', 'M184 44 L184 94', 'M190 74 L222 88'], wheels: [[58, 102], [196, 104]], mirror: true },
  arriere_droit: { body: THREE_QUARTER_BODY, details: ['M84 46 L84 72', 'M184 44 L184 94', 'M190 74 L222 88'], wheels: [[58, 102], [196, 104]], mirror: true },
};

/** Vrai si la silhouette est dessinée retournée (avant à gauche). */
export const isMirrored = (angle: LiveAngle): boolean => SHAPES[angle].mirror;

type Props = { angle: LiveAngle; color: OutlineColor; width: number };

export function CarSilhouette({ angle, color, width }: Props) {
  const shape = SHAPES[angle];
  const stroke = OUTLINE_COLORS[color];
  return (
    <Svg width={width} height={(width * 140) / 240} viewBox="0 0 240 140" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <G transform={shape.mirror ? 'translate(240 0) scale(-1 1)' : undefined}>
        <Path d={shape.body} fill={stroke} fillOpacity={0.1} stroke={stroke} strokeWidth={3.5} strokeLinejoin="round" />
        {shape.details.map((d) => <Path key={d} d={d} fill="none" stroke={stroke} strokeOpacity={0.7} strokeWidth={2.5} strokeLinecap="round" />)}
        {shape.wheels.map(([cx, cy]) => <Path key={`${cx}-${cy}`} d={`M${cx - 15} ${cy} a15 15 0 1 0 30 0 a15 15 0 1 0 -30 0`} fill="none" stroke={stroke} strokeWidth={3.5} />)}
      </G>
    </Svg>
  );
}
