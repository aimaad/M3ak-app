import { Tabs } from 'expo-router/js-tabs';

import { AppTabBar } from '@/components/bottom-tab-bar';

/**
 * Les 5 onglets sont un vrai navigateur : chaque onglet reste monté et garde sa pile d'écrans et sa position de
 * défilement quand on change d'onglet. Les adresses (/clients, /flotte/…) ne changent pas : « (tabs) » est un groupe.
 *
 * `backBehavior="history"` : « retour » ramène à l'écran d'où l'on vient, même s'il est dans un autre onglet (depuis Flotte, ouvrir une location puis revenir
 * ramène à Flotte, plus à l'Accueil). La barre d'onglets nettoie les piles laissées par ces allers-retours (voir stale-tab-stacks.ts).
 */
export default function TabsLayout() {
  return (
    <Tabs backBehavior="history" tabBar={(props) => <AppTabBar {...props} />} screenOptions={{ headerShown: false }}>
      <Tabs.Screen name="accueil" />
      <Tabs.Screen name="flotte" />
      <Tabs.Screen name="clients" />
      <Tabs.Screen name="locations" />
    </Tabs>
  );
}
