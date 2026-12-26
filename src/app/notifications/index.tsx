import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { whatsappLink } from '@/features/rentals/booking/confirmation-message';
import { useMemo, useState } from 'react';
import { ActivityIndicator, Alert, FlatList, Linking, Pressable, RefreshControl, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Pager } from '@/components/pager';
import { ThemedView } from '@/components/themed-view';
import { Palette, Brand } from '@/constants/theme';
import { useMyAgency } from '@/features/agency/hooks';
import { useDismissAllNotifications, useDismissNotification, useNotifications, useRestoreNotifications } from '@/features/notifications/hooks';
import { useUndo } from '@/components/undo-toast';
import { HText } from '@/features/dashboard/home-ui';
import { EmptyDashed } from '@/features/customers/list/list-ui';
import { CATEGORY_ICONS, notificationRoute, notificationView, timeAgo } from '@/features/notifications/render';
import type { AppNotification } from '@/features/notifications/types';
import { useLanguage } from '@/i18n/use-language';
import { usePagination } from '@/lib/pagination';

export default function NotificationsScreen() {
  const { t, language } = useLanguage();
  const agencyId = useMyAgency().data?.agencyId;
  const query = useNotifications(agencyId);
  const dismiss = useDismissNotification(agencyId);
  const dismissAll = useDismissAllNotifications(agencyId);
  const restore = useRestoreNotifications(agencyId);
  const { showUndo } = useUndo();
  const items = useMemo(() => query.data ?? [], [query.data]);
  const [filter, setFilter] = useState<AppNotification['severity'] | 'all'>('all');
  const count = (sev: AppNotification['severity']) => items.filter((i) => i.severity === sev).length;
  const shown = useMemo(() => (filter === 'all' ? items : items.filter((i) => i.severity === filter)), [items, filter]);
  const pagination = usePagination(shown, shown.length === 0);
  const now = new Date();

  function open(item: AppNotification) {
    dismiss.mutate(item.id);
    const route = notificationRoute(item.linkType, item.linkId);
    if (route) router.push(route as never);
  }

  /** Efface tout de suite, puis laisse quelques secondes pour annuler (plus rapide qu'une confirmation). */
  function clearAll() {
    const ids = (query.data ?? []).map((item) => item.id);
    if (ids.length === 0) return;
    dismissAll.mutate(undefined, {
      onSuccess: () =>
        showUndo({
          message: t('undoToast.notificationsCleared'),
          actionLabel: t('undoToast.undo'),
          onUndo: () => restore.mutateAsync(ids),
          onUndoError: () => Alert.alert(t('common.appName'), t('undoToast.failed')),
        }),
    });
  }

  const INK = '#212528';
  const tiles: { key: AppNotification['severity']; label: string; accent?: boolean }[] = [
    { key: 'urgent', label: t('notifications.kpi.urgent'), accent: true },
    { key: 'warning', label: t('notifications.kpi.warning') },
    { key: 'info', label: t('notifications.kpi.info') },
  ];
  const pill = (bg: string): object => ({ flexDirection: 'row', alignItems: 'center', gap: 6, borderRadius: 20, paddingHorizontal: 14, minHeight: 36, backgroundColor: bg });

  const header = (
    <View style={{ gap: 14 }}>
      {items.length > 0 ? (
        <View style={{ marginHorizontal: 20, borderRadius: 22, backgroundColor: INK, flexDirection: 'row', overflow: 'hidden' }}>
          {tiles.map((tile) => {
            const on = filter === tile.key;
            return (
              <Pressable key={tile.key} onPress={() => setFilter((cur) => (cur === tile.key ? 'all' : tile.key))} accessibilityRole="button" accessibilityState={{ selected: on }} style={{ flex: 1, minHeight: 84, padding: 14, gap: 4, backgroundColor: on ? 'rgba(255,255,255,0.1)' : 'transparent' }}>
                <HText font="display" weight="bold" size={26} color={tile.accent || on ? '#EC7A45' : Brand.white}>{count(tile.key)}</HText>
                <HText size={12} color="rgba(255,255,255,0.7)">{tile.label}</HText>
              </Pressable>
            );
          })}
        </View>
      ) : null}
    </View>
  );

  return (
    <ThemedView className="flex-1" style={{ backgroundColor: '#F2F2F0' }}>
      <SafeAreaView className="w-full flex-1" edges={['top', 'left', 'right']}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 20, paddingTop: 10, paddingBottom: 14 }}>
          <Pressable onPress={() => router.back()} accessibilityRole="button" accessibilityLabel={t('common.back')} style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: Brand.white, borderWidth: 1, borderColor: Palette.border, alignItems: 'center', justifyContent: 'center' }}>
            <Ionicons name="chevron-back" size={20} color={Brand.graphite} />
          </Pressable>
          <View style={{ flex: 1, minWidth: 0 }}>
            <HText font="display" weight="bold" size={26} color={Brand.graphite} numberOfLines={1}>{t('notifications.title')}</HText>
            {items.length > 0 ? <HText size={13} color={Palette.textSecondary}>{t('notifications.total', { count: items.length })}</HText> : null}
          </View>
          {items.length > 0 ? (
            <Pressable onPress={clearAll} accessibilityRole="button" style={pill('#F0F0EE')}>
              <Ionicons name="trash-outline" size={15} color={Palette.textSecondary} />
              <HText weight="bold" size={12} color={Palette.textSecondary}>{t('notifications.clearAll')}</HText>
            </Pressable>
          ) : null}
        </View>

        {query.isLoading ? (
          <View className="flex-1 items-center justify-center"><ActivityIndicator color={Palette.primary} /></View>
        ) : query.isError ? (
          <View className="flex-1 items-center justify-center px-8">
            <HText size={14} color={Palette.textSecondary} style={{ textAlign: 'center' }}>{t('notifications.loadError')}</HText>
          </View>
        ) : (
          <FlatList
            data={pagination.items}
            keyExtractor={(item) => item.id}
            ListHeaderComponent={header}
            contentContainerStyle={{ gap: 12, paddingBottom: 40 }}
            refreshControl={<RefreshControl refreshing={query.isFetching} onRefresh={() => void query.refetch()} tintColor={Palette.primary} />}
            renderItem={({ item }) => {
              const view = notificationView(item, t, language);
              const hot = item.severity !== 'info';
              const action = (bg: string, icon: keyof typeof Ionicons.glyphMap, label: string, onPress: () => void) => (
                <Pressable onPress={onPress} accessibilityRole="button" style={pill(bg)}>
                  <Ionicons name={icon} size={14} color={Brand.white} />
                  <HText weight="bold" size={12} color={Brand.white}>{label}</HText>
                </Pressable>
              );
              return (
                <Pressable onPress={() => open(item)} accessibilityRole="button" style={{ marginHorizontal: 20, borderRadius: 24, backgroundColor: Brand.white, borderWidth: 1, borderColor: Palette.border, padding: 14, gap: 10 }}>
                  <View style={{ flexDirection: 'row', gap: 12 }}>
                    <View style={{ width: 44, height: 44, borderRadius: 14, backgroundColor: hot ? '#FFF3EB' : '#F0F0EE', alignItems: 'center', justifyContent: 'center' }}>
                      <Ionicons name={CATEGORY_ICONS[item.category]} size={20} color={hot ? '#CA531D' : Palette.textSecondary} />
                    </View>
                    <View style={{ flex: 1, minWidth: 0, gap: 3 }}>
                      <HText weight="bold" size={15} color={Brand.graphite}>{view.title}</HText>
                      <HText size={13} color={Palette.textSecondary}>{view.body}</HText>
                      {view.branch ? (
                        <View style={{ alignSelf: 'flex-start', borderRadius: 10, paddingHorizontal: 8, paddingVertical: 2, backgroundColor: '#F0F0EE' }}>
                          <HText size={11} color={Brand.graphite}>{`${t('notifications.branch')} : ${view.branch}`}</HText>
                        </View>
                      ) : null}
                    </View>
                    <Pressable onPress={() => dismiss.mutate(item.id)} hitSlop={10} accessibilityRole="button" accessibilityLabel={t('notifications.dismiss')} style={{ width: 32, height: 32, borderRadius: 16, backgroundColor: '#F0F0EE', alignItems: 'center', justifyContent: 'center' }}>
                      <Ionicons name="close" size={16} color={Palette.textSecondary} />
                    </Pressable>
                  </View>
                  <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                      {hot ? <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: '#CA531D' }} /> : null}
                      <HText size={11} color={Palette.textSecondary}>{timeAgo(item.createdAt, now, t)}</HText>
                    </View>
                    <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
                      {item.kind === 'late_extension_failed' && item.linkId
                        ? action(INK, 'calendar-outline', t('retour.rules.extendButton'), () => router.push({ pathname: '/locations/[id]', params: { id: item.linkId as string, prolonger: '1' } }))
                        : null}
                      {view.phone && item.kind === 'return_extend_offer'
                        ? action(INK, 'logo-whatsapp', t('retour.rules.whatsappButton'), () => void Linking.openURL(whatsappLink(view.phone, t('retour.rules.offerWhatsapp', { customer: String(item.params?.customer ?? ''), vehicle: String(item.params?.vehicle ?? '') }))))
                        : null}
                      {view.phone ? action('#CA531D', 'call', t('notifications.call', { phone: view.phone }), () => void Linking.openURL(`tel:${view.phone}`)) : null}
                    </View>
                  </View>
                </Pressable>
              );
            }}
            ListFooterComponent={<Pager page={pagination.page} pageCount={pagination.pageCount} onChange={pagination.setPage} />}
            ListEmptyComponent={
              <View style={{ paddingHorizontal: 20 }}>
                <EmptyDashed icon="notifications-off-outline" text={items.length === 0 ? t('notifications.empty') : t('notifications.emptyFilter')} />
              </View>
            }
          />
        )}
      </SafeAreaView>
    </ThemedView>
  );
}
