import { Redirect, useLocalSearchParams } from 'expo-router';

/** Ancienne inspection de retour (8 photos, ancien rapport) : remplacée par l'inspection actuelle du parcours de retour. Cette adresse est gardée pour qu'un ancien lien ou une ancienne notification n'ouvre jamais l'ancien écran. */
export default function LegacyRedirect() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <Redirect href={{ pathname: '/retour/[id]/etat', params: { id } }} />;
}
