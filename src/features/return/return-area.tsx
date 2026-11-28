import type { ComponentProps } from 'react';

import { ReturnCard } from '@/features/departure/dossier-ui';
import { RentalJourney } from '@/features/rentals/rental-journey';
import type { Rental } from '@/features/rentals/types';

import { usesNewReturnFlow } from './flow';

type Props = {
  rental: Rental;
  /** Inspection de départ de la location (null si aucune) : sa version décide du parcours de retour. */
  departInspection: { version: number } | null;
  journey: ComponentProps<typeof RentalJourney>;
  card: ComponentProps<typeof ReturnCard>;
};

/** Zone « retour » du dossier d'une location EN COURS : nouveau parcours (État · Retenue · Clôture) ou ancien parcours si le départ est ancien. */
export function ReturnArea({ rental, departInspection, journey, card }: Props) {
  if (rental.statut !== 'en_cours') return null;
  return usesNewReturnFlow(departInspection) ? <ReturnCard {...card} /> : <RentalJourney {...journey} />;
}
