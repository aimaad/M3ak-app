import { Redirect } from 'expo-router';
import { Tabs } from 'expo-router/js-tabs';

import { AppTabBar } from '@/components/bottom-tab-bar';
import { useAgencyDetails, useMyAgency } from '@/features/agency/hooks';
import { mustCompleteSetup } from '@/features/agency/setup';

/**
 * Les 5 onglets sont un vrai navigateur : chaque onglet reste monté et garde sa pile d'écrans et sa position de
 * défilement quand on change d'onglet. Les adresses (/clients, /flotte/…) ne changent pas : « (tabs) » est un groupe.
 *
 * `backBehavior="history"` : « retour » ramène à l'écran d'où l'on vient, même s'il est dans un autre onglet (depuis Flotte, ouvrir une location puis revenir
 * ramène à Flotte, plus à l'Accueil). La barre d'onglets nettoie les piles laissées par ces allers-retours (voir stale-tab-stacks.ts).
 */
export default function TabsLayout() {
  // Nouvelle agence : le propriétaire doit d'abord remplir les champs obligatoires (écrans « configuration-agence »).
  const membership = useMyAgency();
  const role = membership.data?.role;
  const details = useAgencyDetails(role === 'owner' ? membership.data?.agencyId : undefined);
  if (mustCompleteSetup(role, details.data)) return <Redirect href="/configuration-agence" />;

  return (
    <Tabs backBehavior="history" tabBar={(props) => <AppTabBar {...props} />} screenOptions={{ headerShown: false }}>
      <Tabs.Screen name="accueil" />
      <Tabs.Screen name="flotte" />
      <Tabs.Screen name="clients" />
      <Tabs.Screen name="locations" />
    </Tabs>
  );
}
