import { Redirect, useLocalSearchParams } from 'expo-router';

/** Ancien écran de retour (formulaire seul, sans retenue sur la caution) : remplacé par le parcours de retour, proposé par la fiche de la location. Cette adresse est gardée pour qu'un ancien lien ou une ancienne notification n'ouvre jamais l'ancien écran. */
export default function LegacyRedirect() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <Redirect href={{ pathname: '/locations/[id]', params: { id } }} />;
}
