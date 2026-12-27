import { Ionicons } from '@expo/vector-icons';
import { router, useSegments } from 'expo-router';
import type { BottomTabBarProps } from 'expo-router/js-tabs';
import { useState } from 'react';
import { Pressable, View } from 'react-native';
import Svg, { Circle, Defs, LinearGradient, Path, Stop } from 'react-native-svg';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ThemedText } from '@/components/themed-text';
import { Brand, homeTextFont } from '@/constants/theme';
import { useDesktopLayout } from '@/hooks/use-desktop-layout';
import { TAB_BAR_BOTTOM_GAP, TAB_BAR_HEIGHT, TAB_BAR_SIDE_GAP } from '@/hooks/use-tab-bar-inset';
import { useLanguage } from '@/i18n/use-language';
import { useForcedTabBar } from '@/lib/force-tab-bar';
import { tabBarPath } from '@/lib/tab-bar-shape';
import { useResetStaleTabStacks, type TabBarState } from '@/lib/stale-tab-stacks';

export type SectionKey = 'accueil' | 'flotte' | 'clients' | 'locations';

const SECTIONS: {
  key: SectionKey;
  href: '/accueil' | '/flotte' | '/clients' | '/locations';
  labelKey: string;
  icon: keyof typeof Ionicons.glyphMap;
  iconActive: keyof typeof Ionicons.glyphMap;
}[] = [
  {
    key: 'accueil',
    href: '/accueil',
    labelKey: 'accueil.title',
    icon: 'home-outline',
    iconActive: 'home',
  },
  {
    key: 'flotte',
    href: '/flotte',
    labelKey: 'flotte.title',
    icon: 'car-outline',
    iconActive: 'car',
  },
  {
    key: 'clients',
    href: '/clients',
    labelKey: 'clients.title',
    icon: 'people-outline',
    iconActive: 'people',
  },
  {
    key: 'locations',
    href: '/locations',
    labelKey: 'locations.title',
    icon: 'key-outline',
    iconActive: 'key',
  },
];

const PLUS_SIZE = 46;
const PLUS_RING = 4;
/** Hauteur dont le bouton « + » dépasse au-dessus de la barre (la zone de la barre grandit d'autant : il reste cliquable). */
const PLUS_LIFT = 16;

/** Ordre dans la barre : Accueil, Flotte, le « + » central, Locations, Clients. Équipe vit dans le menu du profil (avatar). */
const ITEMS: ((typeof SECTIONS)[number] | 'plus')[] = [SECTIONS[0], SECTIONS[1], 'plus', SECTIONS[3], SECTIONS[2]];

/** Barre d'onglets du bas (mobile). Chaque onglet garde sa propre pile d'écrans et sa position de défilement. */
export function AppTabBar({ state, descriptors, emitter, navigateToTab }: BottomTabBarProps) {
  // Nettoie les piles « orphelines » des onglets quittés (écran ouvert depuis un autre onglet) : voir stale-tab-stacks.ts.
  useResetStaleTabStacks(state as unknown as TabBarState, descriptors as unknown as Parameters<typeof useResetStaleTabStacks>[1]);
  const { t, language } = useLanguage();
  const [plusPressed, setPlusPressed] = useState(false);
  const [barWidth, setBarWidth] = useState(0);
  const insets = useSafeAreaInsets();
  const isDesktop = useDesktopLayout();

  const segments = useSegments();
  // Encoche autour du « + » : rayon du bouton (rond + anneau) plus un petit jeu ; le centre du bouton est à (hauteur − dépassement) sous le bord haut.
  const plusDiameter = PLUS_SIZE + PLUS_RING * 2;
  const shape = tabBarPath(barWidth, TAB_BAR_HEIGHT, plusDiameter / 2 + 6, plusDiameter / 2 - PLUS_LIFT);

  // Écran « de détail » d'un onglet (fiche, formulaire, assistant…) : adresse du type /(tabs)/clients/<id>. La barre est
  // alors masquée pour laisser la place aux boutons du bas ; seuls les écrans racines des onglets l'affichent.
  const isDetailScreen = (segments[0] as string) === '(tabs)' && segments.length > 2;

  // Sur grand écran web, le menu latéral remplace la barre du bas.
  const keepBar = useForcedTabBar();
  if (isDesktop || (isDetailScreen && !keepBar)) return null;
  // L'onglet actif se lit dans l'adresse : plus fiable que l'index du navigateur au tout premier affichage.
  const pathParts = segments as string[];
  const currentName = pathParts[0] === '(tabs)' ? pathParts[1] : state.routes[state.index]?.name;

  return (
    // Barre flottante (position absolue : 16 px des bords, 14 px du bas + zone de sécurité) : une pilule graphite (rayon 34,
    // hauteur 68). Les écrans à onglets laissent `useTabBarInset()` en bas de leur contenu pour que rien ne soit caché. Cinq emplacements égaux : Accueil, Flotte, le « + »
    // orange central (nouvelle location), Locations, Clients. Actif : orange ; inactif : gris clair. Seule ombre : grise, légère.
    <View
      pointerEvents="box-none"
      style={{
        position: 'absolute',
        bottom: TAB_BAR_BOTTOM_GAP + insets.bottom,
        start: Math.max(insets.left, 0) + TAB_BAR_SIDE_GAP,
        end: Math.max(insets.right, 0) + TAB_BAR_SIDE_GAP,
        paddingTop: PLUS_LIFT,
      }}
    >
      <View
        accessibilityRole="tablist"
        onLayout={(event) => setBarWidth(event.nativeEvent.layout.width)}
        style={{ height: TAB_BAR_HEIGHT, flexDirection: 'row', alignItems: 'center', ...(barWidth === 0 ? { backgroundColor: Brand.graphite, borderRadius: TAB_BAR_HEIGHT / 2 } : null) }}
      >
        {/* Fond graphite : une pilule dont le bord haut est creusé autour du « + » (le bouton flotte dans l'encoche). */}
        <Svg width={barWidth} height={TAB_BAR_HEIGHT} style={{ position: 'absolute', top: 0, start: 0 }} pointerEvents="none">
          <Path d={shape.path} fill={Brand.graphite} />
          <Path d={shape.path} fill="none" stroke="rgba(255,255,255,0.09)" strokeWidth={1} />
        </Svg>
        {ITEMS.map((item) => {
          if (item === 'plus') {
            // Emplacement central réservé : le bouton « + » flotte au-dessus (voir plus bas).
            return <View key="plus" style={{ flex: 1 }} />;
          }
          const section = item;
          const route = state.routes.find((candidate) => candidate.name === section.key);
          const selected = section.key === currentName;
          return (
            <Pressable
              key={section.key}
              onPress={() => {
                if (!route) return;
                const event = emitter.emit({ type: 'tabPress', target: route.key, canPreventDefault: true });
                // On compare à l'onglet réellement affiché par le navigateur (et non à l'adresse) : sinon un clic est
                // ignoré quand les deux ne concordent plus.
                const focused = state.routes[state.index]?.key === route.key;
                if (!focused && !event.defaultPrevented) navigateToTab(route.key);
              }}
              style={{ flex: 1, minHeight: 56, alignItems: 'center', justifyContent: 'center', gap: 1 }}
              accessibilityRole="tab"
              accessibilityState={{ selected }}
              accessibilityLabel={t(section.labelKey)}
            >
              <View style={{ width: 54, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center', backgroundColor: selected ? 'rgba(236,122,69,0.2)' : 'transparent' }}>
                <Ionicons name={selected ? section.iconActive : section.icon} size={22} color={selected ? Brand.orangeLight : Brand.mutedOnDark} />
              </View>
              <ThemedText
                type="small"
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.8}
                style={{
                  color: selected ? Brand.orangeLight : Brand.mutedOnDark,
                  fontSize: 10,
                  lineHeight: 13,
                  fontFamily: homeTextFont(language, selected ? 'semibold' : 'medium'),
                }}
              >
                {t(section.labelKey)}
              </ThemedText>
            </Pressable>
          );
        })}
      </View>
      {/* Bouton « Nouvelle location » : grand rond orange en dégradé (clair en haut, foncé en bas), anneau blanc épais, ombre douce ;
          il dépasse de la barre vers le haut. */}
      <View pointerEvents="box-none" style={{ position: 'absolute', top: 0, start: 0, end: 0, alignItems: 'center' }}>
        <Pressable
          onPress={() => router.push('/locations/nouveau')}
          onPressIn={() => setPlusPressed(true)}
          onPressOut={() => setPlusPressed(false)}
          accessibilityRole="button"
          accessibilityLabel={t('locations.addRental')}
          hitSlop={8}
        >
          <View
            style={{
              width: PLUS_SIZE + PLUS_RING * 2,
              height: PLUS_SIZE + PLUS_RING * 2,
              borderRadius: (PLUS_SIZE + PLUS_RING * 2) / 2,
              backgroundColor: Brand.white,
              alignItems: 'center',
              justifyContent: 'center',
              shadowColor: '#000000',
              shadowOpacity: 0.3,
              shadowRadius: 8,
              shadowOffset: { width: 0, height: 4 },
              elevation: 8,
              transform: [{ scale: plusPressed ? 0.94 : 1 }],
            }}
          >
            <Svg width={PLUS_SIZE} height={PLUS_SIZE}>
              <Defs>
                <LinearGradient id="plusGradient" x1="0" y1="0" x2="0" y2="1">
                  <Stop offset="0" stopColor={plusPressed ? '#E2652F' : '#EE8450'} />
                  <Stop offset="1" stopColor={plusPressed ? '#B84A18' : '#CA531D'} />
                </LinearGradient>
              </Defs>
              <Circle cx={PLUS_SIZE / 2} cy={PLUS_SIZE / 2} r={PLUS_SIZE / 2} fill="url(#plusGradient)" />
            </Svg>
            <View pointerEvents="none" style={{ position: 'absolute', alignItems: 'center', justifyContent: 'center' }}>
              <Ionicons name="add" size={30} color={Brand.white} />
            </View>
          </View>
        </Pressable>
      </View>
    </View>
  );
}
