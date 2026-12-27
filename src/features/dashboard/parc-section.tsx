import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { Pressable, View } from 'react-native';

import { Brand } from '@/constants/theme';
import { useLanguage } from '@/i18n/use-language';

import { ArrowLink, HText, MicroLabel } from './home-ui';

/** Au-delà, la grille de voitures se résume en « +N » pour rester lisible. */
const MAX_CELLS = 40;
const FREE = '#7BC47F';
const RENTED = '#EC7A45';
const INSPECT = Brand.parcInspect;

export type ParcCounts = { free: number; rented: number; toInspect: number; total: number };

/** Une case par véhicule, rangées : en location, à inspecter, disponibles (les cases sont plafonnées à `MAX_CELLS`). */
export function parcCells(counts: ParcCounts): { status: 'rented' | 'toInspect' | 'free'; color: string }[] {
  const all = [
    ...Array.from({ length: counts.rented }, () => ({ status: 'rented' as const, color: RENTED })),
    ...Array.from({ length: counts.toInspect }, () => ({ status: 'toInspect' as const, color: INSPECT })),
    ...Array.from({ length: counts.free }, () => ({ status: 'free' as const, color: FREE })),
  ];
  return all.slice(0, MAX_CELLS);
}

/**
 * « Parc » : carte sombre. Taux d'occupation en grand avec sa barre, une grille d'une case par voiture (couleur = état aujourd'hui,
 * comme un parking vu de dessus), puis trois compteurs. La répartition est celle du bloc Disponibilités (`parcCounts`) :
 * Disponibles = libres ; En location = louées, en retard et à confirmer ; À inspecter = inspection, entretien et indisponibles.
 */
export function ParcSection({ counts, occupancyPct, periodLabel }: { counts: ParcCounts; occupancyPct: number; periodLabel: string }) {
  const { t } = useLanguage();
  const cells = parcCells(counts);
  const hidden = Math.max(0, counts.rented + counts.toInspect + counts.free - cells.length);
  const pct = Math.max(0, Math.min(100, occupancyPct));
  const rows = [
    { key: 'available', color: FREE, value: counts.free },
    { key: 'rented', color: RENTED, value: counts.rented },
    { key: 'toInspect', color: INSPECT, value: counts.toInspect },
  ] as const;

  return (
    <View style={{ gap: 14, paddingHorizontal: 20 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, flexShrink: 1 }}>
          <MicroLabel size={11} track={0.16}>{t('accueil.home.parc.title')}</MicroLabel>
          <HText size={12} color="#6B7275" numberOfLines={1}>{t('accueil.home.parc.count', { count: counts.total })}</HText>
        </View>
        <ArrowLink label={t('accueil.home.parc.see')} onPress={() => router.push('/flotte')} />
      </View>

      <View style={{ borderRadius: 26, backgroundColor: Brand.graphite, padding: 18, gap: 18 }}>
        {/* Taux d'occupation */}
        <View style={{ gap: 10 }}>
          <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 8 }}>
            <HText font="display" weight="bold" size={46} color={Brand.white} style={{ lineHeight: 50 }}>{`${pct} %`}</HText>
            <HText size={14} color={Brand.mutedOnDark} numberOfLines={1} style={{ flexShrink: 1 }}>{`${t('accueil.home.parc.occupancy')} · ${periodLabel}`}</HText>
          </View>
          <View accessibilityRole="progressbar" accessibilityLabel={t('accueil.home.parc.gauge', { pct })} style={{ height: 10, borderRadius: 5, backgroundColor: 'rgba(255,255,255,0.14)', overflow: 'hidden' }}>
            {pct > 0 ? <View style={{ width: `${pct}%`, height: 10, borderRadius: 5, backgroundColor: RENTED }} /> : null}
          </View>
        </View>

        {/* Le parc vu de dessus : une case par voiture */}
        {cells.length > 0 ? (
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
            {cells.map((cell, i) => (
              <View key={i} style={{ width: 30, height: 30, borderRadius: 9, backgroundColor: cell.color, alignItems: 'center', justifyContent: 'center' }}>
                <Ionicons name="car-sport" size={16} color={Brand.graphite} />
              </View>
            ))}
            {hidden > 0 ? (
              <View style={{ minWidth: 30, height: 30, borderRadius: 9, paddingHorizontal: 6, backgroundColor: 'rgba(255,255,255,0.14)', alignItems: 'center', justifyContent: 'center' }}>
                <HText weight="bold" size={11} color={Brand.white}>{`+${hidden}`}</HText>
              </View>
            ) : null}
          </View>
        ) : null}

        {/* Les trois compteurs */}
        <View style={{ flexDirection: 'row', gap: 8 }}>
          {rows.map((row) => (
            <Pressable key={row.key} onPress={() => router.push('/flotte')} accessibilityRole="button" accessibilityLabel={`${row.value} ${t(`accueil.home.parc.${row.key}`)}`}
              style={{ flex: 1, minHeight: 72, borderRadius: 18, padding: 12, gap: 4, backgroundColor: 'rgba(255,255,255,0.08)' }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: row.color }} />
                <HText size={11} color={Brand.mutedOnDark} numberOfLines={1} style={{ flexShrink: 1 }}>{t(`accueil.home.parc.${row.key}`)}</HText>
              </View>
              <HText font="display" weight="bold" size={26} color={Brand.white} style={{ lineHeight: 30 }}>{String(row.value)}</HText>
            </Pressable>
          ))}
        </View>
      </View>
    </View>
  );
}
