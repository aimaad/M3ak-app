import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Animated, Modal, PanResponder, Pressable, View } from 'react-native';

import { Brand } from '@/constants/theme';
import { HText } from '@/features/dashboard/home-ui';

const CLOSE_DISTANCE = 90;
const CLOSE_VELOCITY = 0.8;

/**
 * Fenêtre qui monte du bas de l'écran (calendriers, listes). On la ferme en la faisant glisser vers le bas par la poignée ou le titre,
 * ou en touchant le fond sombre. Le contenu (calendrier…) garde ses propres gestes : seul le haut de la fenêtre se glisse.
 */
export function DraggableSheet({ visible, title, onClose, children }: { visible: boolean; title?: string; onClose: () => void; children: ReactNode }) {
  const [offset] = useState(() => new Animated.Value(0));
  const onCloseRef = useRef(onClose);
  useEffect(() => {
    onCloseRef.current = onClose;
  });
  // À chaque ouverture, la fenêtre repart de sa place normale.
  useEffect(() => {
    if (visible) offset.setValue(0);
  }, [visible, offset]);

  const [animateClose] = useState(() => () => {
    Animated.timing(offset, { toValue: 600, duration: 180, useNativeDriver: true }).start(() => onCloseRef.current());
  });
  const [responder] = useState(() =>
    PanResponder.create({
      onMoveShouldSetPanResponder: (_e, g) => g.dy > 6 && Math.abs(g.dy) > Math.abs(g.dx),
      onPanResponderMove: (_e, g) => offset.setValue(Math.max(0, g.dy)),
      onPanResponderRelease: (_e, g) => {
        if (g.dy > CLOSE_DISTANCE || g.vy > CLOSE_VELOCITY) animateClose();
        else Animated.spring(offset, { toValue: 0, useNativeDriver: true }).start();
      },
    })
  );
  const close = animateClose;

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={close}>
      <Pressable style={{ flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,0.35)' }} onPress={close} accessibilityLabel={title}>
        <Animated.View style={{ transform: [{ translateY: offset }] }}>
          <Pressable onPress={() => undefined} style={{ backgroundColor: Brand.white, borderTopLeftRadius: 28, borderTopRightRadius: 28, paddingBottom: 28 }}>
            <View {...responder.panHandlers} style={{ paddingTop: 10, paddingBottom: 8, paddingHorizontal: 20, gap: 10 }}>
              <View style={{ alignSelf: 'center', width: 44, height: 5, borderRadius: 3, backgroundColor: '#D4D4D1' }} />
              {title ? <HText font="display" weight="bold" size={18} color={Brand.graphite}>{title}</HText> : null}
            </View>
            <View style={{ paddingHorizontal: 12, gap: 12 }}>{children}</View>
          </Pressable>
        </Animated.View>
      </Pressable>
    </Modal>
  );
}
