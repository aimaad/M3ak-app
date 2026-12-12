import { Ionicons } from '@expo/vector-icons';
import { useQueryClient } from '@tanstack/react-query';
import { router, useIsFocused, useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ThemedView } from '@/components/themed-view';
import { Brand, Palette } from '@/constants/theme';
import { useMyAgency } from '@/features/agency/hooks';
import { HText } from '@/features/dashboard/home-ui';
import { SearchBox } from '@/features/rentals/booking/ui';
import { useTabBarInset } from '@/hooks/use-tab-bar-inset';
import { useRefreshOnFocus } from '@/hooks/use-refresh-on-focus';
import { useLanguage } from '@/i18n/use-language';

import type { DateQuery } from './api';
import { DateChip, DateSheet } from './date-filter';
import { queryOf, rangeOfFocus, sameRange, withPreset, type DateRange } from './date-range';
import { focusQuery, parseFocus } from './focus';
import { headerDate } from './format';
import { useNowTicker, useTicketCounts, useTicketPage } from './hooks';
import { EMPTY_COUNTS, pageCountOf, type ListFilter, type TicketCounts } from './model';
import { needsSecondTick, PILE_CAP, PILE_MAX, pickTile, pilesOf, TERMINATED_PAGE, tileOfFocus, TILES, type PileId, type Tile } from './wallet';
import { WalletTicket } from './wallet-ticket';

const TILE_GLYPH: Record<Tile, string> = { retard: '!', cloturer: '✓', route: '→', venir: '◷', termine: '✓', toutes: '≡' };
const PILE_COUNT_KEY: Record<PileId, (c: TicketCounts) => number> = { traiter: (c) => c.retard + c.cloturer, route: (c) => c.route, venir: (c) => c.venir, termine: (c) => c.termine, annulee: (c) => c.annulee };
const tileCountOf = (tile: Tile, c: TicketCounts) => (tile === 'toutes' ? c.toutes : tile === 'retard' ? c.retard : tile === 'cloturer' ? c.cloturer : tile === 'route' ? c.route : tile === 'venir' ? c.venir : c.termine);

function FilterTile({ tile, count, active, onPress }: { tile: Tile; count: number; active: boolean; onPress: () => void }) {
  const { t } = useLanguage();
  const hot = tile === 'retard' || tile === 'cloturer';
  const label = t(`locations.wallet.tiles.${tile}`);
  const numColor = hot && count > 0 ? (active ? Brand.orangeLight : Brand.orange) : active ? Brand.white : Palette.textPrimary;
  const iconStyle = tile === 'retard' ? { backgroundColor: Brand.orange } : hot ? { borderWidth: 1.5, borderColor: Brand.orange } : { backgroundColor: active ? Brand.surfaceOnDark : '#F1F2F2' };
  const iconColor = tile === 'retard' ? Brand.white : hot ? Brand.orange : active ? Brand.white : Palette.textSecondary;
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityState={{ selected: active }} accessibilityLabel={t('locations.wallet.a11yTile', { label, count })}
      style={{ width: '31.8%', height: 66, borderRadius: 16, paddingVertical: 10, paddingHorizontal: 12, justifyContent: 'space-between', backgroundColor: active ? Brand.graphite : Brand.white, borderWidth: 1, borderColor: active ? Brand.graphite : Palette.border }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <HText font="display" weight="bold" size={22} color={numColor} style={{ lineHeight: 24 }}>{String(count)}</HText>
        <View style={[{ width: 22, height: 22, borderRadius: 11, alignItems: 'center', justifyContent: 'center' }, iconStyle]}><HText weight="bold" size={12} color={iconColor}>{TILE_GLYPH[tile]}</HText></View>
      </View>
      <HText weight="semibold" size={12} color={active ? Brand.white : Palette.textPrimary} numberOfLines={1}>{label}</HText>
    </Pressable>
  );
}

type PileProps = {
  id: PileId; filter: ListFilter; range?: { from: string | null; to: string | null }; search?: string; dates?: DateQuery; paged: boolean; page: number; onPage: (p: number) => void;
  firstPile: boolean; openId: string | null | undefined; onToggle: (id: string) => void; nowMs: number; canAddPhoto: boolean; hideWhenEmpty: boolean;
};

/** Une pile titrée : 4 billets au plus puis « Voir les N », ou pagination serveur (10 par page). */
function Pile({ id, filter, range, search, dates, paged, page, onPage, firstPile, openId, onToggle, nowMs, canAddPhoto, hideWhenEmpty }: PileProps) {
  const { t } = useLanguage();
  const [expanded, setExpanded] = useState(false);
  const per = paged ? TERMINATED_PAGE : expanded ? PILE_MAX : PILE_CAP;
  const list = useTicketPage(filter, paged ? page : 1, range, per, search, dates);
  const rows = list.data?.rows ?? [];
  const total = list.data?.total ?? 0;
  if (hideWhenEmpty && !list.isLoading && total === 0) return null;
  const pageCount = pageCountOf(total, TERMINATED_PAGE);
  const showMore = !paged && !expanded && total > rows.length;
  const minute = Math.floor(nowMs / 60000) * 60000;
  return (
    <View style={{ paddingTop: 18 }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', paddingHorizontal: 2, paddingBottom: 10 }}>
        <HText weight="bold" size={12} track={0.12} accessibilityRole="header">{t(`locations.wallet.piles.${id}`)}</HText>
        <HText weight="semibold" size={12} color={Palette.textSecondary}>{t('locations.wallet.count', { count: total })}</HText>
      </View>
      {list.isLoading ? <ActivityIndicator color={Palette.primary} style={{ paddingVertical: 20 }} /> : null}
      {rows.map((row, i) => {
        const open = openId === undefined ? firstPile && i === 0 : openId === row.id;
        return <WalletTicket key={row.id} row={row} index={i} open={open} onToggle={() => onToggle(row.id)} canAddPhoto={canAddPhoto} nowMs={needsSecondTick(row, nowMs) ? nowMs : minute} />;
      })}
      {showMore ? (
        <Pressable onPress={() => setExpanded(true)} accessibilityRole="button" style={{ marginTop: 10, height: 44, borderRadius: 14, borderWidth: 1, borderStyle: 'dashed', borderColor: '#C9CDCF', alignItems: 'center', justifyContent: 'center' }}>
          <HText weight="bold" size={13}>{t('locations.wallet.more', { count: total })}</HText>
        </Pressable>
      ) : null}
      {paged && pageCount > 1 ? <Pagination page={page} pageCount={pageCount} onPage={onPage} /> : null}
    </View>
  );
}

function Pagination({ page, pageCount, onPage }: { page: number; pageCount: number; onPage: (p: number) => void }) {
  const { t, language } = useLanguage();
  const rtl = language === 'ar';
  const arrow = (dir: 'prev' | 'next') => {
    const disabled = dir === 'prev' ? page <= 1 : page >= pageCount;
    const icon = dir === 'prev' ? (rtl ? 'chevron-forward' : 'chevron-back') : rtl ? 'chevron-back' : 'chevron-forward';
    return (
      <Pressable disabled={disabled} onPress={() => onPage(dir === 'prev' ? page - 1 : page + 1)} accessibilityRole="button" accessibilityLabel={t(`locations.wallet.pager.${dir}`)} accessibilityState={{ disabled }}
        style={{ width: 44, height: 44, borderRadius: 22, borderWidth: 1, borderColor: Palette.border, backgroundColor: Brand.white, alignItems: 'center', justifyContent: 'center', opacity: disabled ? 0.45 : 1 }}>
        <Ionicons name={icon} size={16} color={disabled ? '#C9CDCF' : Brand.graphite} />
      </Pressable>
    );
  };
  return (
    <View accessibilityLabel={t('locations.wallet.pager.label')} style={{ paddingTop: 18, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6 }}>
      {arrow('prev')}
      <View style={{ height: 44, borderRadius: 22, backgroundColor: Brand.graphite, paddingHorizontal: 16, justifyContent: 'center' }}><HText weight="bold" size={13} color={Brand.white}>{t('locations.wallet.pager.page', { page, count: pageCount })}</HText></View>
      {arrow('next')}
    </View>
  );
}

/** Texte tapé dans la recherche, avec un délai avant d'interroger le serveur. */
function useDebounced(value: string, ms = 350): string {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), ms);
    return () => clearTimeout(timer);
  }, [value, ms]);
  return debounced;
}

/** Liste mobile des locations : portefeuille de billets (piles qui se chevauchent), tuiles de filtre, recherche côté serveur. */
export function WalletScreen() {
  useRefreshOnFocus([['rentals']]);
  const { t, language } = useLanguage();
  const qc = useQueryClient();
  const tabInset = useTabBarInset();
  const agency = useMyAgency();
  const role = agency.data?.role;
  const canAddPhoto = role === 'owner' || role === 'manager';
  const focused = useIsFocused();
  const nowMs = useNowTicker(focused, 1000);
  // En-tête : heure du téléphone, mise à jour chaque minute.
  const headerMinute = Math.floor(nowMs / 60000);
  const header = useMemo(() => headerDate(headerMinute * 60000, language), [headerMinute, language]);

  // Filtre de dates : gardé tant que l'écran reste ouvert (fiche puis retour), jamais d'une ouverture de l'app à l'autre.
  const [manualRange, setManualRange] = useState<DateRange | null>(null);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [showCancelled, setShowCancelled] = useState(false);
  const [cancelPage, setCancelPage] = useState(1);
  const [tile, setTile] = useState<Tile>('toutes');
  const [openId, setOpenId] = useState<string | null | undefined>(undefined);
  const [termPage, setTermPage] = useState(1);
  const [searching, setSearching] = useState(false);
  const [query, setQuery] = useState('');
  const search = useDebounced(query.trim());

  // Chiffre touché sur l'accueil (?focus=…&period=…) : la tuile correspondante est active ; la liste reste filtrée par le serveur jusqu'au retrait.
  const params = useLocalSearchParams<{ focus?: string; period?: string; tile?: string }>();
  const focusKey = `${params.focus ?? ''}|${params.period ?? ''}`;
  const [focusCleared, setFocusCleared] = useState<string | null>(null);
  const parsed = parseFocus(params.focus, params.period);
  const activeFocus = parsed && focusCleared !== focusKey ? parsed : null;
  const focusRange = useMemo(() => (activeFocus ? focusQuery(activeFocus.focus, activeFocus.period) : null), [activeFocus?.focus, activeFocus?.period]); // eslint-disable-line react-hooks/exhaustive-deps
  // Lien direct vers une tuile (?tile=venir : par exemple « contrats à signer » dans une notification), retiré dès qu'on choisit une autre tuile.
  const [tileParamCleared, setTileParamCleared] = useState<string | null>(null);
  const urlTile = TILES.includes(params.tile as Tile) && tileParamCleared !== params.tile ? (params.tile as Tile) : null;
  const baseTile: Tile = urlTile ?? tile;
  const activeTile: Tile = activeFocus ? tileOfFocus(activeFocus.focus) : baseTile;

  // Période affichée sur la pastille : celle d'un chiffre de l'accueil (même plage que l'accueil) tant qu'il est actif, sinon le choix manuel.
  const focusDates = useMemo(() => (activeFocus ? rangeOfFocus(activeFocus.focus, activeFocus.period) : null), [activeFocus?.focus, activeFocus?.period]); // eslint-disable-line react-hooks/exhaustive-deps
  const pillRange: DateRange | null = activeFocus ? focusDates : manualRange;
  const pillDates = useMemo(() => queryOf(pillRange), [pillRange]);
  // Les piles d'un chiffre de l'accueil portent déjà leur propre période (même règle serveur) : le filtre de dates ne s'y ajoute pas.
  const listDates = activeFocus ? undefined : pillDates;
  const counts = useTicketCounts(pillDates);
  const c = counts.data ?? EMPTY_COUNTS;

  const pickRange = (range: DateRange | null) => {
    setFocusCleared(focusKey);
    setManualRange(range && withPreset(range));
    setSheetOpen(false);
    setOpenId(undefined); setTermPage(1); setCancelPage(1);
  };

  const choose = (picked: Tile) => {
    // Tuile et dates se retirent séparément : quitter le filtre de l'accueil garde sa période dans la pastille.
    if (activeFocus && focusDates && !sameRange(manualRange, focusDates)) setManualRange(focusDates);
    setFocusCleared(focusKey);
    setTileParamCleared(params.tile ?? null);
    setTile(activeFocus ? picked : pickTile(baseTile, picked));
    setOpenId(undefined);
    setTermPage(1);
  };

  const piles = useMemo(() => {
    if (focusRange) return [{ id: pilesOf(activeTile)[0].id, filter: focusRange.filter as ListFilter, range: { from: focusRange.from, to: focusRange.to } }];
    return pilesOf(baseTile).map((p) => ({ ...p, range: undefined }));
  }, [focusRange, activeTile, baseTile]);
  const firstPileId = (piles.find((p) => (focusRange ? true : PILE_COUNT_KEY[p.id](c) > 0)) ?? piles[0]).id;
  const toggle = (id: string) => setOpenId((cur) => ((cur === undefined ? false : cur === id) ? null : id));
  const refresh = () => { void qc.invalidateQueries({ queryKey: ['rentals'] }); };

  const searchActive = searching && search.length > 0;
  const results = useTicketPage('toutes', 1, undefined, PILE_MAX, searchActive ? search : undefined, pillDates);

  return (
    <ThemedView className="flex-1">
      <SafeAreaView className="w-full flex-1" edges={['top', 'left', 'right']}>
        <ScrollView
          contentContainerStyle={{ paddingHorizontal: 20, paddingTop: 8, paddingBottom: tabInset + 24 }}
          refreshControl={<RefreshControl refreshing={false} onRefresh={refresh} tintColor={Palette.primary} />}
          keyboardShouldPersistTaps="handled"
        >
          <View style={{ gap: 16 }}>
            <View style={{ flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between' }}>
              <View style={{ gap: 3, flexShrink: 1 }}>
                <HText weight="semibold" size={13} color={Palette.textSecondary}>{header}</HText>
                <HText font="display" weight="bold" size={32} accessibilityRole="header">{t('locations.wallet.title')}</HText>
              </View>
              <View style={{ flexDirection: 'row', gap: 8 }}>
                <Pressable onPress={() => { setSearching((v) => !v); setQuery(''); }} accessibilityRole="button" accessibilityLabel={t(searching ? 'locations.wallet.searchClose' : 'locations.wallet.search')} style={{ width: 44, height: 44, borderRadius: 22, borderWidth: 1, borderColor: Palette.border, backgroundColor: Brand.white, alignItems: 'center', justifyContent: 'center' }}>
                  <Ionicons name={searching ? 'close' : 'search'} size={18} color={Brand.graphite} />
                </Pressable>
                <Pressable onPress={() => router.push('/locations/calendrier')} accessibilityRole="button" accessibilityLabel={t('locations.wallet.planning')} style={{ width: 44, height: 44, borderRadius: 22, borderWidth: 1, borderColor: Palette.border, backgroundColor: Brand.white, alignItems: 'center', justifyContent: 'center' }}>
                  <Ionicons name="calendar-outline" size={18} color={Brand.graphite} />
                </Pressable>
              </View>
            </View>

            <DateChip range={pillRange} onOpen={() => setSheetOpen(true)} onClear={() => pickRange(null)} />

            {searching ? <SearchBox value={query} onChangeText={setQuery} placeholder={t('locations.wallet.searchPlaceholder')} active={query.length > 0} autoFocus /> : null}

            {!searchActive ? (
              <View accessibilityRole="radiogroup" accessibilityLabel={t('locations.wallet.tilesLabel')} style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                {TILES.map((tl) => <FilterTile key={tl} tile={tl} count={tileCountOf(tl, c)} active={activeTile === tl} onPress={() => choose(tl)} />)}
              </View>
            ) : null}
          </View>

          {searchActive ? (
            <View style={{ paddingTop: 18 }}>
              <HText weight="semibold" size={12} color={Palette.textSecondary} style={{ paddingBottom: 10 }}>{t('locations.wallet.searchResults', { count: results.data?.total ?? 0 })}</HText>
              {results.isLoading ? <ActivityIndicator color={Palette.primary} /> : null}
              {(results.data?.rows ?? []).map((row, i) => (
                <WalletTicket key={row.id} row={row} index={i} open={openId === undefined ? (results.data?.total ?? 0) === 1 : openId === row.id} onToggle={() => toggle(row.id)} canAddPhoto={canAddPhoto} nowMs={needsSecondTick(row, nowMs) ? nowMs : Math.floor(nowMs / 60000) * 60000} />
              ))}
              {!results.isLoading && (results.data?.total ?? 0) === 0 ? <HText color={Palette.textSecondary} style={{ textAlign: 'center', paddingTop: 24 }}>{t('locations.wallet.searchEmpty')}</HText> : null}
            </View>
          ) : (
            <View>
              {counts.isError ? (
                <View style={{ alignItems: 'center', paddingTop: 40, gap: 12 }}>
                  <HText color={Palette.textSecondary}>{t('locations.wallet.loadError')}</HText>
                  <Pressable onPress={() => void counts.refetch()} accessibilityRole="button" style={{ minHeight: 44, paddingHorizontal: 18, borderRadius: 12, borderWidth: 1, borderColor: Palette.border, justifyContent: 'center' }}><HText weight="semibold">{t('locations.wallet.retry')}</HText></Pressable>
                </View>
              ) : null}
              {piles.map((p) => (
                <Pile key={`${p.id}-${p.filter}`} id={p.id} filter={p.filter} range={p.range} dates={listDates} paged={p.id === 'termine' || !!focusRange} page={termPage} onPage={setTermPage}
                  firstPile={p.id === firstPileId} openId={openId} onToggle={toggle} nowMs={nowMs} canAddPhoto={canAddPhoto} hideWhenEmpty={baseTile === 'toutes' && !focusRange} />
              ))}
              {!counts.isLoading && tileCountOf(activeTile, c) === 0 && !focusRange ? (
                <View style={{ marginTop: 24, padding: 24, borderRadius: 18, borderWidth: 1.5, borderStyle: 'dashed', borderColor: Palette.border, alignItems: 'center', gap: 12 }}>
                  <HText weight="semibold">{t('locations.wallet.empty')}</HText>
                  {baseTile !== 'toutes' ? <Pressable onPress={() => choose('toutes')} accessibilityRole="button" style={{ minHeight: 44, paddingHorizontal: 18, borderRadius: 12, backgroundColor: Brand.graphite, justifyContent: 'center' }}><HText weight="semibold" color={Brand.white}>{t('locations.wallet.seeAll')}</HText></Pressable> : null}
                </View>
              ) : null}
              {/* Tout en bas, après les terminées : les annulées ne sont dans aucune tuile ni dans « Toutes » ; le nombre vient du serveur (et suit le filtre de dates). */}
              {!activeFocus && (c.annulee > 0 || showCancelled) ? (
                <View style={{ paddingTop: 8 }}>
                  {showCancelled ? <Pile key="annulee" id="annulee" filter="annulee" dates={listDates} paged page={cancelPage} onPage={setCancelPage} firstPile={false} openId={openId ?? null} onToggle={toggle} nowMs={nowMs} canAddPhoto={canAddPhoto} hideWhenEmpty={false} /> : null}
                  <Pressable onPress={() => { setShowCancelled((v) => !v); setCancelPage(1); }} accessibilityRole="button" accessibilityState={{ expanded: showCancelled }} style={{ marginTop: 18, minHeight: 44, alignItems: 'center', justifyContent: 'center' }}>
                    <HText weight="semibold" size={13} color={Palette.textSecondary} style={{ textDecorationLine: 'underline' }}>{showCancelled ? t('locations.wallet.hideCancelled') : t('locations.wallet.showCancelled', { count: c.annulee })}</HText>
                  </Pressable>
                </View>
              ) : null}
            </View>
          )}
        </ScrollView>
        <DateSheet visible={sheetOpen} range={pillRange} onClose={() => setSheetOpen(false)} onPick={pickRange} />
      </SafeAreaView>
    </ThemedView>
  );
}
