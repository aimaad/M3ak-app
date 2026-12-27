import { Ionicons } from '@expo/vector-icons';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Alert, Image, Pressable, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { DraggableSheet } from '@/components/draggable-sheet';
import { Pager } from '@/components/pager';
import { ScreenHeader } from '@/components/screen-header';
import { ThemedView } from '@/components/themed-view';
import { Brand, Palette } from '@/constants/theme';
import { loadProofUrls } from '@/features/chat/proof-api';
import { HText } from '@/features/dashboard/home-ui';
import { useMyAgency } from '@/features/agency/hooks';
import { Field } from '@/features/customers/form/form-ui';
import { useDamageActions, useDepositCovered, useVehicleDamageHistory } from '@/features/vehicles/damages/api';
import { damageCounts, matchesFilter, pageOf, paymentState, repairState, sortDamages, type DamageFilter, type DamageRow } from '@/features/vehicles/damages/logic';
import { useLanguage } from '@/i18n/use-language';

const FILTERS: DamageFilter[] = ['all', 'todo', 'unpaid', 'repaired'];
const ORANGE_SOFT = '#FFF3EB';
const ORANGE_TEXT = '#A8431A';
const OK_SOFT = '#E8F3EC';

function Pill({ label, tone }: { label: string; tone: 'ok' | 'todo' | 'neutral' }) {
  const palette = tone === 'ok' ? { bg: OK_SOFT, fg: Palette.success } : tone === 'todo' ? { bg: ORANGE_SOFT, fg: ORANGE_TEXT } : { bg: '#F0F0EE', fg: Palette.textSecondary };
  return (
    <View style={{ backgroundColor: palette.bg, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4 }}>
      <HText weight="semibold" size={11} color={palette.fg}>
        {label}
      </HText>
    </View>
  );
}

function Thumb({ label, url }: { label: string; url: string | undefined }) {
  const { t } = useLanguage();
  return (
    <View style={{ flex: 1, gap: 4 }}>
      <View style={{ height: 96, borderRadius: 12, backgroundColor: '#F0F0EE', overflow: 'hidden', alignItems: 'center', justifyContent: 'center' }}>
        {url ? <Image source={{ uri: url }} style={{ width: '100%', height: '100%' }} resizeMode="cover" accessibilityLabel={label} /> : <HText size={11} color={Palette.textSecondary}>{t('vehicleDamages.noPhoto')}</HText>}
      </View>
      <HText weight="semibold" size={11} color={Palette.textSecondary}>
        {label}
      </HText>
    </View>
  );
}

function ActionButton({ label, onPress, primary }: { label: string; onPress: () => void; primary?: boolean }) {
  const [pressed, setPressed] = useState(false);
  return (
    <Pressable onPress={onPress} onPressIn={() => setPressed(true)} onPressOut={() => setPressed(false)} accessibilityRole="button" style={{ flexGrow: 1, flexBasis: '45%' }}>
      <View style={{ minHeight: 46, borderRadius: 23, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 14, backgroundColor: primary ? Brand.orangeLight : '#F0F0EE', opacity: pressed ? 0.8 : 1 }}>
        <HText weight="bold" size={13} color={primary ? Brand.white : Brand.graphite} style={{ textAlign: 'center' }}>
          {label}
        </HText>
      </View>
    </Pressable>
  );
}

function DamageCard({ row, urls, locale, canManage, covered, onMark, onUndo }: { row: DamageRow; urls: Record<string, string>; locale: string; canManage: boolean; covered: boolean; onMark: (row: DamageRow, kind: 'paid' | 'repaired') => void; onUndo: (row: DamageRow, kind: 'paid' | 'repaired') => void }) {
  const { t } = useLanguage();
  const date = (iso: string) => new Date(iso).toLocaleDateString(locale, { day: 'numeric', month: 'long', year: 'numeric' });
  const payment = paymentState(row);
  const repaired = repairState(row) === 'repaired';
  const via = row.detectedVia === 'depart' || row.detectedVia === 'retour' || row.detectedVia === 'reference' ? t(`vehicleDamages.via.${row.detectedVia}`) : t('vehicleDamages.via.other');
  const title = [t(`inspection.analysis.zonesLabel.${row.zone}`), t(`inspection.analysis.types.${row.type}`)].join(' · ');
  const hasPhotos = !!(row.beforePhotoId || row.afterPhotoId);
  return (
    <View style={{ backgroundColor: Brand.white, borderRadius: 20, borderWidth: 1, borderColor: Palette.border, padding: 16, gap: 12 }}>
      <View style={{ gap: 6 }}>
        <HText weight="bold" size={16}>
          {title}
        </HText>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
          <Pill label={t(`retour.etat.severities.${row.gravite}`)} tone="neutral" />
          <Pill label={repaired ? t('vehicleDamages.repaired') : t('vehicleDamages.notRepaired')} tone={repaired ? 'ok' : 'todo'} />
          {payment !== 'na' ? <Pill label={payment === 'paid' ? t('vehicleDamages.paid') : t('vehicleDamages.unpaid')} tone={payment === 'paid' ? 'ok' : 'todo'} /> : null}
        </View>
      </View>

      {hasPhotos ? (
        <View style={{ flexDirection: 'row', gap: 10 }}>
          <Thumb label={t('vehicleDamages.before')} url={row.beforePhotoId ? urls[row.beforePhotoId] : undefined} />
          <Thumb label={t('vehicleDamages.found')} url={row.afterPhotoId ? urls[row.afterPhotoId] : undefined} />
        </View>
      ) : null}

      <View style={{ gap: 8 }}>
        <Line icon="camera-outline" text={row.detectedAt ? t('vehicleDamages.detectedOn', { date: date(row.detectedAt), via }) : t('vehicleDamages.detectedUnknown')} />
        {row.attribution === 'location' ? (
          <Pressable
            disabled={!row.rentalId}
            onPress={() => row.rentalId && router.push({ pathname: '/locations/[id]', params: { id: row.rentalId } })}
            accessibilityRole="button"
          >
            <Line icon="person-outline" text={t('vehicleDamages.responsibleCustomer', { customer: row.customer ?? '—', rental: row.rentalNumber ?? '' })} strong />
          </Pressable>
        ) : (
          <Line icon="person-outline" text={t(row.attribution === 'agence' ? 'vehicleDamages.responsibleAgency' : 'vehicleDamages.responsibleUnknown')} />
        )}
        {payment === 'paid' ? <Line icon="cash-outline" text={row.paidAt ? t('vehicleDamages.paidOn', { date: date(row.paidAt) }) : t('vehicleDamages.paid')} /> : null}
        {payment === 'paid' && row.paidNote ? <Line icon="document-text-outline" text={row.paidNote} muted /> : null}
        <Line icon="construct-outline" text={repaired ? (row.repairedAt ? t('vehicleDamages.repairedOn', { date: date(row.repairedAt) }) : t('vehicleDamages.repaired')) : t('vehicleDamages.notRepaired')} />
        {repaired && row.repairNote ? <Line icon="document-text-outline" text={row.repairNote} muted /> : null}
        {payment === 'unpaid' && covered ? <Line icon="wallet-outline" text={t('vehicleDamages.coveredByDeposit')} /> : null}
        {row.source === 'manuel' ? <Line icon="create-outline" text={t('vehicleDamages.manual')} muted /> : null}
      </View>

      {canManage ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {payment === 'unpaid' ? <ActionButton primary label={t('vehicleDamages.markPaid')} onPress={() => onMark(row, 'paid')} /> : null}
          {payment === 'paid' ? <ActionButton label={t('vehicleDamages.undoPaid')} onPress={() => onUndo(row, 'paid')} /> : null}
          {!repaired ? <ActionButton primary={payment !== 'unpaid'} label={t('vehicleDamages.markRepaired')} onPress={() => onMark(row, 'repaired')} /> : <ActionButton label={t('vehicleDamages.undoRepaired')} onPress={() => onUndo(row, 'repaired')} />}
        </View>
      ) : null}
    </View>
  );
}

function Line({ icon, text, strong, muted }: { icon: keyof typeof Ionicons.glyphMap; text: string; strong?: boolean; muted?: boolean }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 8 }}>
      <Ionicons name={icon} size={16} color={Palette.textSecondary} style={{ marginTop: 1 }} />
      <HText size={13} weight={strong ? 'semibold' : 'regular'} color={muted ? Palette.textSecondary : Palette.textPrimary} style={{ flex: 1 }}>
        {text}
      </HText>
    </View>
  );
}

/** Historique des dommages d'une voiture : quand, qui, preuves (photos), payé par le locataire, réparé. */
export default function VehicleDamagesScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t, language } = useLanguage();
  const locale = language === 'ar' ? 'ar-MA' : 'fr-FR';
  const query = useVehicleDamageHistory(id);
  const agency = useMyAgency();
  const canManage = agency.data?.role === 'owner' || agency.data?.role === 'manager';
  const coveredQuery = useDepositCovered(id, canManage);
  const covered = useMemo(() => new Set(coveredQuery.data ?? []), [coveredQuery.data]);
  const actions = useDamageActions(id);
  // Fenêtre de confirmation (avec une note facultative) avant de marquer « payé » ou « réparé ».
  const [marking, setMarking] = useState<{ row: DamageRow; kind: 'paid' | 'repaired' } | null>(null);
  const [note, setNote] = useState('');
  const busy = actions.paid.isPending || actions.repaired.isPending;
  const failed = () => Alert.alert(t('common.appName'), t('vehicleDamages.actionError'));
  const confirmMark = () => {
    if (!marking) return;
    const { row, kind } = marking;
    const done = { onSuccess: () => { setMarking(null); setNote(''); }, onError: failed };
    if (kind === 'paid') actions.paid.mutate({ id: row.id, paid: true, note }, done);
    else actions.repaired.mutate({ id: row.id, repaired: true, note }, done);
  };
  const undo = (row: DamageRow, kind: 'paid' | 'repaired') =>
    Alert.alert(t('common.appName'), t(kind === 'paid' ? 'vehicleDamages.undoPaidConfirm' : 'vehicleDamages.undoRepairedConfirm'), [
      { text: t('common.cancel'), style: 'cancel' },
      { text: t('vehicleDamages.undoYes'), onPress: () => (kind === 'paid' ? actions.paid.mutate({ id: row.id, paid: false }, { onError: failed }) : actions.repaired.mutate({ id: row.id, repaired: false }, { onError: failed })) },
    ]);
  const [filter, setFilter] = useState<DamageFilter>('all');
  const [page, setPage] = useState(1);
  const [urls, setUrls] = useState<Record<string, string>>({});

  const all = useMemo(() => sortDamages(query.data ?? []), [query.data]);
  const counts = useMemo(() => damageCounts(all), [all]);
  const filtered = useMemo(() => all.filter((row) => matchesFilter(row, filter)), [all, filter]);
  const current = pageOf(filtered, page);
  const photoIds = current.items.flatMap((row) => [row.beforePhotoId, row.afterPhotoId]).filter((value): value is string => !!value).join(',');

  useEffect(() => {
    let active = true;
    if (photoIds) void loadProofUrls(photoIds.split(',')).then((next) => active && setUrls((previous) => ({ ...previous, ...next }))).catch(() => undefined);
    return () => {
      active = false;
    };
  }, [photoIds]);

  return (
    <ThemedView className="flex-1" style={{ backgroundColor: '#F2F2F0' }}>
      <SafeAreaView className="w-full flex-1" edges={['top', 'left', 'right']}>
        <ScreenHeader title={t('vehicleDamages.title')} showBack />
        {query.isLoading ? (
          <View className="flex-1 items-center justify-center">
            <ActivityIndicator color={Palette.primary} />
          </View>
        ) : query.isError ? (
          <View className="flex-1 items-center justify-center px-8">
            <HText size={14} color={Palette.textSecondary} style={{ textAlign: 'center' }}>
              {t('vehicleDamages.error')}
            </HText>
          </View>
        ) : all.length === 0 ? (
          <View className="flex-1 items-center justify-center gap-2 px-8">
            <Ionicons name="shield-checkmark-outline" size={40} color={Palette.textSecondary} />
            <HText weight="semibold" size={15}>
              {t('vehicleDamages.empty')}
            </HText>
            <HText size={13} color={Palette.textSecondary} style={{ textAlign: 'center' }}>
              {t('vehicleDamages.emptyHint')}
            </HText>
          </View>
        ) : (
          <ScrollView contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: 40, paddingTop: 4, gap: 14 }}>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
              {FILTERS.map((key) => {
                const selected = filter === key;
                return (
                  <Pressable key={key} onPress={() => { setFilter(key); setPage(1); }} accessibilityRole="button" accessibilityState={{ selected }}>
                    <View style={{ borderRadius: 999, paddingHorizontal: 14, paddingVertical: 9, backgroundColor: selected ? Brand.graphite : Brand.white, borderWidth: 1, borderColor: selected ? Brand.graphite : Palette.border }}>
                      <HText weight="semibold" size={13} color={selected ? Brand.white : Palette.textPrimary}>
                        {`${t(`vehicleDamages.filters.${key}`)} · ${counts[key]}`}
                      </HText>
                    </View>
                  </Pressable>
                );
              })}
            </ScrollView>

            {current.items.length === 0 ? (
              <HText size={13} color={Palette.textSecondary} style={{ textAlign: 'center', paddingVertical: 24 }}>
                {t('vehicleDamages.noneInFilter')}
              </HText>
            ) : (
              current.items.map((row) => <DamageCard key={row.id} row={row} urls={urls} locale={locale} canManage={canManage} covered={covered.has(row.id)} onMark={(r, kind) => { setNote(''); setMarking({ row: r, kind }); }} onUndo={undo} />)
            )}
            <Pager page={current.page} pageCount={current.pageCount} onChange={setPage} />
          </ScrollView>
        )}
      </SafeAreaView>

      <DraggableSheet visible={marking !== null} title={marking ? t(marking.kind === 'paid' ? 'vehicleDamages.paidSheetTitle' : 'vehicleDamages.repairedSheetTitle') : undefined} onClose={() => setMarking(null)}>
        <View style={{ gap: 14, paddingHorizontal: 20, paddingBottom: 28 }}>
          {marking ? (
            <HText size={13} color={Palette.textSecondary}>
              {[t(`inspection.analysis.zonesLabel.${marking.row.zone}`), t(`inspection.analysis.types.${marking.row.type}`)].join(' · ')}
            </HText>
          ) : null}
          <Field label={t('vehicleDamages.noteLabel')} value={note} onChangeText={setNote} placeholder={t(marking?.kind === 'paid' ? 'vehicleDamages.notePaidPlaceholder' : 'vehicleDamages.noteRepairedPlaceholder')} multiline />
          <ActionButton primary label={busy ? t('vehicleDamages.saving') : t('vehicleDamages.confirm')} onPress={() => !busy && confirmMark()} />
        </View>
      </DraggableSheet>
    </ThemedView>
  );
}
