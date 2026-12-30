import { useState, type ReactNode } from 'react';
import { Dimensions, ScrollView, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useLanguage } from '@/i18n/use-language';

import { Backdrop, BG, CAR_CENTER_SHIFT, CAR_RATIO, CAR_VISUAL_BOTTOM, CAR_VISUAL_TOP, CarScene, LanguagePill } from './auth-shell';

/** Part de la hauteur de l'écran réservée à la voiture (en haut) ; le formulaire se centre dans le reste. */
const CAR_ZONE = 0.34;

/**
 * Écran d'accès à formulaire long : la voiture reste visible en haut, le formulaire est centré dans l'espace sous elle et ne bouge
 * pas tout seul. Le clavier est géré par le système (marge ajoutée sous le contenu) : aucune animation ni calcul de défilement ici,
 * donc rien qui monte, descend ou se fige. Pour les formulaires de plusieurs champs (configuration de l'agence).
 */
export function StaticAuthShell({ left, children }: { left: ReactNode; children: ReactNode }) {
  const { language } = useLanguage();
  const { width } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  // Hauteur de référence figée au premier affichage : l'ouverture du clavier ne redimensionne rien.
  const [baseHeight] = useState(() => Dimensions.get('window').height);
  const rtl = language === 'ar';
  const headerBottom = insets.top + 10 + 54;

  const zoneBottom = baseHeight * CAR_ZONE;
  const spaceAbove = zoneBottom - 8 - headerBottom;
  const idealWidth = Math.min(baseHeight < 740 ? width * 0.84 : width * 0.93, 520);
  const fitWidth = spaceAbove / (CAR_VISUAL_BOTTOM - CAR_VISUAL_TOP) / CAR_RATIO;
  const carWidth = Math.min(idealWidth, fitWidth);
  const carVisible = carWidth >= width * 0.5;
  const carHeight = carWidth * CAR_RATIO;
  const carTop = zoneBottom - 8 - carHeight * CAR_VISUAL_BOTTOM;
  const carLeft = (width - carWidth) / 2 + carWidth * CAR_CENTER_SHIFT;

  return (
    <View style={{ flex: 1, backgroundColor: BG, direction: rtl ? 'rtl' : 'ltr' }}>
      <Backdrop width={width} height={baseHeight} />
      {carVisible ? (
        <View style={{ position: 'absolute', top: carTop, left: carLeft }} pointerEvents="none">
          <CarScene width={carWidth} height={carHeight} top={carTop} screenHeight={baseHeight} />
        </View>
      ) : null}

      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={{ flexGrow: 1, justifyContent: 'center', paddingTop: zoneBottom, paddingHorizontal: 24, paddingBottom: insets.bottom + 24 }}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        automaticallyAdjustKeyboardInsets
        showsVerticalScrollIndicator={false}
      >
        {children}
      </ScrollView>

      <View style={{ position: 'absolute', top: insets.top + 10, start: 24, end: 24, height: 54, direction: 'ltr', flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        {left}
        <LanguagePill />
      </View>
    </View>
  );
}
