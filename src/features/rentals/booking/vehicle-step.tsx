import { Ionicons } from '@expo/vector-icons';
import { useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, View } from 'react-native';

import { Brand, Palette } from '@/constants/theme';
import { HText } from '@/features/dashboard/home-ui';
import { displayName } from '@/features/vehicles/detail/names';
import { isolatePlate } from '@/features/vehicles/plate-bidi';
import { VehicleImage } from '@/features/vehicles/vehicle-image';
import type { Vehicle } from '@/features/vehicles/types';
import { useLanguage } from '@/i18n/use-language';

import type { UnavailableReason } from '../availability';
import { ChipRow, ChoiceChip, CompactPlate, SearchBox } from './ui';

export type VehicleChoice = { vehicle: Vehicle; total: number | null; perDay: number | null };

type Props = {
  free: VehicleChoice[];
  unavailable: { vehicle: Vehicle; reason: UnavailableReason }[];
  selectedId: string | null;
  recommendedId: string | null;
  recommendationScope: 'category' | 'all';
  onSelect: (vehicle: Vehicle) => void;
  money: (value: number) => string;
  formatDay: (iso: string) => string;
  /** Voitures libres proposées pour les réservations « à réaffecter » qui bloquent une voiture (clé : identifiant de la voiture bloquée). */
  reassign?: Record<string, string[]>;
  /** « Décaler mes dates » : cherche le prochain créneau libre de même durée (accessoires choisis compris). */
  onShift?: (vehicle: Vehicle) => void;
  shiftingId?: string | null;
  /** La voiture choisie avant un changement de dates n'est plus libre. */
  pickedBecameUnavailable: string | null;
};

const specsOf = (vehicle: Vehicle, t: (key: string) => string) => [vehicle.transmission ? t(`vehicle.transmission.${vehicle.transmission}`) : null, t(`vehicle.fuel.${vehicle.carburant}`)].filter(Boolean).join(' · ');

function Badge({ reason, scope }: { reason: string; scope: string }) {
  const [open, setOpen] = useState(false);
  const { t } = useLanguage();
  return (
    <Pressable onPress={() => setOpen((value) => !value)} accessibilityRole="button" accessibilityLabel={`${t('locations.booking.vehicle.recommended')} : ${reason}`} accessibilityHint={scope} style={{ position: 'absolute', start: 6, top: 6, maxWidth: 160 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 3, backgroundColor: 'rgba(32,37,39,0.86)', borderRadius: 7, paddingHorizontal: 6, paddingVertical: 3 }}>
        <Ionicons name="sparkles" size={9} color={Brand.orangeLight} />
        <HText weight="bold" size={10} color={Brand.white} numberOfLines={open ? 3 : 1}>
          {open ? reason : t('locations.booking.vehicle.recommended')}
        </HText>
      </View>
    </Pressable>
  );
}

/** Étape 2 : voitures libres (photo, plaque, prix de la période), recherche, catégories, voiture conseillée, voitures déjà louées. */
export function VehicleStep({ free, unavailable, selectedId, recommendedId, recommendationScope, onSelect, money, formatDay, pickedBecameUnavailable, reassign = {}, onShift, shiftingId = null }: Props) {
  const { t } = useLanguage();
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<string>('all');
  const [showBusy, setShowBusy] = useState(false);

  const counts = useMemo(() => {
    const map = new Map<string, number>();
    for (const { vehicle } of free) map.set(vehicle.categorie ?? 'autre', (map.get(vehicle.categorie ?? 'autre') ?? 0) + 1);
    return map;
  }, [free]);

  const needle = query.trim().toLowerCase();
  const visible = free.filter(({ vehicle }) => {
    if (category !== 'all' && (vehicle.categorie ?? 'autre') !== category) return false;
    if (!needle) return true;
    return `${vehicle.marque} ${vehicle.modele} ${vehicle.immatriculation}`.toLowerCase().includes(needle) || vehicle.immatriculation.replace(/\W/g, '').toLowerCase().includes(needle.replace(/\W/g, ''));
  });

  return (
    <View style={{ gap: 14 }}>
      {pickedBecameUnavailable ? (
        <View style={{ borderRadius: 14, backgroundColor: Palette.warningSoft, padding: 12 }}>
          <HText weight="semibold" size={13} color={Palette.warning}>
            {t('locations.booking.vehicle.pickedUnavailable', { vehicle: pickedBecameUnavailable })}
          </HText>
        </View>
      ) : null}

      <SearchBox value={query} onChangeText={setQuery} placeholder={t('locations.booking.vehicle.search')} />

      <ChipRow>
        <ChoiceChip label={`${t('locations.booking.vehicle.all')} · ${free.length}`} height={38} selected={category === 'all'} onPress={() => setCategory('all')} />
        {[...counts.entries()].map(([key, count]) => (
          <ChoiceChip key={key} label={`${key === 'autre' ? t('locations.booking.vehicle.other') : t(`vehicle.category.${key}`)} · ${count}`} height={38} selected={category === key} onPress={() => setCategory(key)} />
        ))}
      </ChipRow>

      {free.length === 0 ? (
        <HText size={14} color={Palette.textSecondary}>
          {t('locations.booking.vehicle.none')}
        </HText>
      ) : null}

      <View style={{ gap: 10 }}>
        {visible.map(({ vehicle, total, perDay }) => {
          const on = selectedId === vehicle.id;
          return (
            <Pressable key={vehicle.id} onPress={() => onSelect(vehicle)} accessibilityRole="radio" accessibilityState={{ checked: on, selected: on }} accessibilityLabel={`${displayName(vehicle)} ${isolatePlate(vehicle.immatriculation)}`} style={{ borderRadius: 20, backgroundColor: Brand.white, padding: 10, paddingEnd: 14, flexDirection: 'row', alignItems: 'center', gap: 12, borderWidth: on ? 1.5 : 1, borderColor: on ? Brand.orange : Palette.border }}>
              <View style={{ width: 104, height: 78 }}>
                <VehicleImage vehicle={vehicle} width={104} height={78} radius={14}>
                  {recommendedId === vehicle.id ? <Badge reason={t(recommendationScope === 'category' ? 'locations.booking.vehicle.recommendedWhyCategory' : 'locations.booking.vehicle.recommendedWhy')} scope="" /> : null}
                </VehicleImage>
              </View>
              <View style={{ flex: 1, minWidth: 0, gap: 5 }}>
                <HText weight="bold" size={15} numberOfLines={1}>
                  {displayName(vehicle)}
                </HText>
                <CompactPlate plate={vehicle.immatriculation} />
                <HText size={12} color={Palette.textSecondary} numberOfLines={1}>
                  {specsOf(vehicle, t)}
                </HText>
              </View>
              {total !== null ? (
                <View style={{ alignItems: 'flex-end', gap: 2 }}>
                  <HText font="display" weight="bold" size={16}>
                    {money(total)}
                  </HText>
                  {perDay !== null ? (
                    <HText size={11} color={Palette.textSecondary}>
                      {t('locations.booking.vehicle.perDay', { amount: perDay.toLocaleString('fr-FR') })}
                    </HText>
                  ) : null}
                </View>
              ) : null}
              {on ? (
                <View style={{ position: 'absolute', end: -6, top: -6, width: 22, height: 22, borderRadius: 11, backgroundColor: Brand.orange, borderWidth: 2, borderColor: Palette.surface, alignItems: 'center', justifyContent: 'center' }}>
                  <Ionicons name="checkmark" size={12} color={Brand.white} />
                </View>
              ) : null}
            </Pressable>
          );
        })}
      </View>

      {unavailable.length > 0 ? (
        <View style={{ gap: 8 }}>
          <Pressable onPress={() => setShowBusy((value) => !value)} accessibilityRole="button" accessibilityState={{ expanded: showBusy }} style={{ minHeight: 44, borderRadius: 16, borderWidth: 1, borderStyle: 'dashed', borderColor: '#C9CDCE', flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 14 }}>
            <Ionicons name="information-circle-outline" size={16} color={Palette.textSecondary} />
            <HText size={13} color={Palette.textSecondary} style={{ flex: 1 }}>
              {t('locations.booking.vehicle.unavailable', { count: unavailable.length })}
            </HText>
            <HText weight="semibold" size={13} color={Brand.orangeUrgentText}>
              {t(showBusy ? 'locations.booking.vehicle.hide' : 'locations.booking.vehicle.see')}
            </HText>
          </Pressable>
          {showBusy
            ? unavailable.map(({ vehicle, reason }) => (
                <View key={vehicle.id} style={{ borderRadius: 16, borderWidth: 1, borderColor: Palette.border, backgroundColor: Palette.surfaceAlt, padding: 12, gap: 2, opacity: 0.8 }}>
                  <HText weight="semibold" size={14}>
                    {displayName(vehicle)}
                  </HText>
                  <HText size={12} color={Palette.textSecondary}>
                    {reason.kind === 'booked' ? t('locations.booking.vehicle.bookedUntil', { date: formatDay(reason.freeFrom) }) : reason.kind === 'late' ? t('locations.booking.vehicle.lateReturn', { date: formatDay(reason.expectedSince) }) : t(`locations.wizard.reasons.${reason.kind}`)}
                  </HText>
                  {reason.kind === 'booked' && reason.toReassign ? (
                    <View style={{ gap: 2, paddingTop: 2 }}>
                      <HText weight="semibold" size={12} color={Brand.orangeUrgentText}>
                        {t('locations.booking.vehicle.toReassign')}
                      </HText>
                      <HText size={12} color={Palette.textSecondary}>
                        {(reassign[vehicle.id] ?? []).length > 0 ? t('locations.booking.vehicle.reassignProposals', { list: (reassign[vehicle.id] ?? []).join(', ') }) : t('locations.booking.vehicle.reassignNone')}
                      </HText>
                    </View>
                  ) : null}
                  {onShift && (reason.kind === 'booked' || reason.kind === 'late') ? (
                    <Pressable onPress={() => onShift(vehicle)} disabled={shiftingId !== null} accessibilityRole="button" accessibilityState={{ busy: shiftingId === vehicle.id }} style={{ minHeight: 44, alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: 6, justifyContent: 'center' }}>
                      {shiftingId === vehicle.id ? <ActivityIndicator size="small" color={Brand.orangeUrgentText} /> : <Ionicons name="calendar-outline" size={16} color={Brand.orangeUrgentText} />}
                      <HText weight="bold" size={13} color={Brand.orangeUrgentText}>
                        {shiftingId === vehicle.id ? t('locations.booking.vehicle.shifting') : t('locations.booking.vehicle.shift')}
                      </HText>
                    </Pressable>
                  ) : null}
                </View>
              ))
            : null}
        </View>
      ) : null}
    </View>
  );
}
