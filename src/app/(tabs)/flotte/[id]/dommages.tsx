import { Ionicons } from '@expo/vector-icons';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Image, Pressable, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Pager } from '@/components/pager';
import { ScreenHeader } from '@/components/screen-header';
import { ThemedView } from '@/components/themed-view';
import { Brand, Palette } from '@/constants/theme';
import { loadProofUrls } from '@/features/chat/proof-api';
import { HText } from '@/features/dashboard/home-ui';
import { useVehicleDamageHistory } from '@/features/vehicles/damages/api';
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

function DamageCard({ row, urls, locale }: { row: DamageRow; urls: Record<string, string>; locale: string }) {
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
        {row.source === 'manuel' ? <Line icon="create-outline" text={t('vehicleDamages.manual')} muted /> : null}
      </View>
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
              current.items.map((row) => <DamageCard key={row.id} row={row} urls={urls} locale={locale} />)
            )}
            <Pager page={current.page} pageCount={current.pageCount} onChange={setPage} />
          </ScrollView>
        )}
      </SafeAreaView>
    </ThemedView>
  );
}
