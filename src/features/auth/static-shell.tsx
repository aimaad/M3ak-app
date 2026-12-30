import { type ReactNode } from 'react';
import { ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useLanguage } from '@/i18n/use-language';

import { BG, LanguagePill } from './auth-shell';

/**
 * Écran d'accès « formulaire en haut » : l'en-tête (gauche libre + langue) reste fixe, le formulaire commence juste dessous et
 * ne bouge pas tout seul. Le clavier est géré par le système (marge ajoutée sous le contenu) : aucune animation ni calcul de
 * défilement ici, donc rien qui monte, descend ou se fige. Pour les formulaires de plusieurs champs (configuration de l'agence).
 */
export function StaticAuthShell({ left, children }: { left: ReactNode; children: ReactNode }) {
  const { language } = useLanguage();
  const insets = useSafeAreaInsets();
  const rtl = language === 'ar';
  const headerBottom = insets.top + 10 + 54;

  return (
    <View style={{ flex: 1, backgroundColor: BG, direction: rtl ? 'rtl' : 'ltr' }}>
      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={{ flexGrow: 1, paddingTop: headerBottom + 18, paddingHorizontal: 24, paddingBottom: insets.bottom + 32 }}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        automaticallyAdjustKeyboardInsets
        showsVerticalScrollIndicator={false}
      >
        {children}
      </ScrollView>
      <View style={{ position: 'absolute', top: insets.top + 10, start: 24, end: 24, height: 54, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        {left}
        <LanguagePill />
      </View>
    </View>
  );
}
