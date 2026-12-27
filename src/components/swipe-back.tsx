import { router } from 'expo-router';
import { useState } from 'react';
import { PanResponder, Platform, View } from 'react-native';

import { useSingleScreenOnTop } from '@/lib/edge-swipe';

const EDGE = 16;
const DISTANCE = 56;

function edgeResponder(direction: 1 | -1) {
  return PanResponder.create({
    onMoveShouldSetPanResponder: (_e, g) => Math.abs(g.dx) > 12 && Math.abs(g.dx) > 2 * Math.abs(g.dy),
    onPanResponderRelease: (_e, g) => {
      // direction 1 : bord gauche, glisser vers la droite ; -1 : bord droit, glisser vers la gauche.
      if (g.dx * direction >= DISTANCE && Math.abs(g.dy) < 80 && router.canGoBack()) router.back();
    },
  });
}

/**
 * Android : revenir à la page précédente en glissant le doigt depuis le bord de l'écran (gauche vers la droite, ou droite vers la gauche).
 * iOS le fait déjà nativement, depuis n'importe où sur l'écran (voir `lib/stack-options.ts`). Deux fines bandes seulement, pour ne pas gêner
 * les listes qui défilent ni les zones de signature.
 */
export function SwipeBackEdges() {
  const [left] = useState(() => edgeResponder(1));
  const [right] = useState(() => edgeResponder(-1));
  const alone = useSingleScreenOnTop();
  // Android : toujours. iOS : seulement quand l'écran est seul dans sa pile (ouvert depuis un autre onglet) ; sinon le glissement natif s'en charge.
  if (Platform.OS !== 'android' && !(Platform.OS === 'ios' && alone)) return null;
  const strip = { position: 'absolute' as const, top: 0, bottom: 0, width: EDGE, zIndex: 50 };
  return (
    <View pointerEvents="box-none" style={{ position: 'absolute', top: 0, bottom: 0, left: 0, right: 0 }}>
      <View {...left.panHandlers} style={{ ...strip, left: 0 }} />
      <View {...right.panHandlers} style={{ ...strip, right: 0 }} />
    </View>
  );
}
