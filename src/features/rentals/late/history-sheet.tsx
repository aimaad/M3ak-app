import { Ionicons } from '@expo/vector-icons';
import { useMemo, useState } from 'react';
import { Animated, Modal, PanResponder, Pressable, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Brand, Palette } from '@/constants/theme';
import { HText, MicroLabel } from '@/features/dashboard/home-ui';
import { paginate } from '@/features/rentals/dossier/closure';
import { HistoryRow } from '@/features/rentals/fiche/fiche-ui';
import { useLanguage } from '@/i18n/use-language';

export type HistorySheetRow = { id: string; title: string; detail: string; onPress?: () => void };
const PAGE_SIZE = 8;

/** Historique complet : une feuille qui monte du bas ; on la ferme avec la croix, en touchant à côté ou en glissant la petite barre vers le bas. */
export function HistorySheet({ visible, onClose, rows }: { visible: boolean; onClose: () => void; rows: HistorySheetRow[] }) {
  const { t } = useLanguage();
  const [dragY] = useState(() => new Animated.Value(0));
  const [page, setPage] = useState(1);
  const view = paginate(rows, page, PAGE_SIZE);
  const grabber = useMemo(() => PanResponder.create({
    onStartShouldSetPanResponder: () => true,
    onMoveShouldSetPanResponder: (_, g) => g.dy > 4,
    onPanResponderMove: (_, g) => { if (g.dy > 0) dragY.setValue(g.dy); },
    onPanResponderRelease: (_, g) => {
      if (g.dy > 90 || g.vy > 0.8) { dragY.setValue(0); onClose(); }
      else Animated.spring(dragY, { toValue: 0, useNativeDriver: true }).start();
    },
  }), [dragY, onClose]);

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose} statusBarTranslucent>
      <View style={{ flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(32,37,39,0.5)' }}>
        <Pressable style={{ flex: 1 }} onPress={onClose} accessibilityRole="button" accessibilityLabel={t('locations.late.history.close')} />
        <Animated.View style={{ maxHeight: '82%', transform: [{ translateY: dragY }] }}>
          <SafeAreaView edges={['bottom', 'left', 'right']} style={{ backgroundColor: '#F6F6F5', borderTopLeftRadius: 30, borderTopRightRadius: 30, minHeight: 320 }}>
            <View {...grabber.panHandlers} style={{ height: 44, justifyContent: 'center' }}>
              <View style={{ alignSelf: 'center', width: 44, height: 5, borderRadius: 3, backgroundColor: '#C9CDCF' }} />
            </View>
            <View style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: 20, paddingBottom: 8, gap: 10 }}>
              <Ionicons name="time-outline" size={20} color={Palette.textPrimary} />
              <MicroLabel color={Palette.textSecondary} size={11} track={0.14}>{t('locations.late.history.title')}</MicroLabel>
              <View style={{ flex: 1 }} />
              <Pressable onPress={onClose} accessibilityRole="button" accessibilityLabel={t('locations.late.history.close')} hitSlop={6} style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: '#ECEEEE', alignItems: 'center', justifyContent: 'center' }}>
                <Ionicons name="close" size={20} color="#202527" />
              </Pressable>
            </View>
            <ScrollView contentContainerStyle={{ paddingHorizontal: 20, paddingTop: 8, paddingBottom: 28 }}>
              {rows.length === 0 ? <HText size={13} color={Palette.textSecondary}>{t('locations.late.history.empty')}</HText> : view.rows.map((r, i) => {
                const row = <HistoryRow title={r.title} detail={r.detail} first={i === 0} last={i === view.rows.length - 1} />;
                return r.onPress ? (
                  <Pressable key={r.id} onPress={() => { onClose(); r.onPress?.(); }} accessibilityRole="button" accessibilityLabel={r.title}>{row}</Pressable>
                ) : <View key={r.id}>{row}</View>;
              })}
            </ScrollView>
            {view.pages > 1 ? (
              <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 20, paddingBottom: 16, gap: 10 }}>
                <Pressable onPress={() => setPage(view.page - 1)} disabled={view.page <= 1} accessibilityRole="button" accessibilityState={{ disabled: view.page <= 1 }} style={{ minHeight: 44, minWidth: 100, borderRadius: 16, backgroundColor: '#ECEEEE', alignItems: 'center', justifyContent: 'center', paddingHorizontal: 14, opacity: view.page <= 1 ? 0.4 : 1 }}>
                  <HText weight="bold" size={13}>{t('locations.late.history.prev')}</HText>
                </Pressable>
                <HText size={12} color={Palette.textSecondary} style={{ textAlign: 'center', flexShrink: 1 }}>{t('locations.late.history.page', { page: view.page, pages: view.pages })}</HText>
                <Pressable onPress={() => setPage(view.page + 1)} disabled={view.page >= view.pages} accessibilityRole="button" accessibilityState={{ disabled: view.page >= view.pages }} style={{ minHeight: 44, minWidth: 100, borderRadius: 16, backgroundColor: Brand.graphite, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 14, opacity: view.page >= view.pages ? 0.4 : 1 }}>
                  <HText weight="bold" size={13} color={Brand.white}>{t('locations.late.history.next')}</HText>
                </Pressable>
              </View>
            ) : null}
          </SafeAreaView>
        </Animated.View>
      </View>
    </Modal>
  );
}
