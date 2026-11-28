import { render, screen } from '@testing-library/react-native';

import { usesNewReturnFlow } from '../flow';
import { ReturnArea } from '../return-area';

/* eslint-disable @typescript-eslint/no-require-imports */
jest.mock('@/features/rentals/rental-journey', () => ({ RentalJourney: () => { const { Text: T } = require('react-native'); return <T>ANCIEN_PARCOURS_DE_RETOUR</T>; } }));
jest.mock('@/features/departure/dossier-ui', () => ({ ReturnCard: () => { const { Text: T } = require('react-native'); return <T>NOUVEAU_PARCOURS_DE_RETOUR</T>; } }));
/* eslint-enable @typescript-eslint/no-require-imports */

const rental = (statut: string) => ({ id: 'r1', statut }) as never;
const props = { journey: {} as never, card: {} as never };

describe('retour d\'une location en cours : ancien ou nouveau parcours', () => {
  it('départ avec l\'ANCIENNE inspection : l\'ancien parcours de retour reste accessible', async () => {
    await render(<ReturnArea rental={rental('en_cours')} departInspection={{ version: 1 }} {...props} />);
    expect(screen.getByText('ANCIEN_PARCOURS_DE_RETOUR')).toBeTruthy();
    expect(screen.queryByText('NOUVEAU_PARCOURS_DE_RETOUR')).toBeNull();
  });

  it('aucune inspection de départ enregistrée (location très ancienne) : ancien parcours aussi', async () => {
    await render(<ReturnArea rental={rental('en_cours')} departInspection={null} {...props} />);
    expect(screen.getByText('ANCIEN_PARCOURS_DE_RETOUR')).toBeTruthy();
  });

  it('départ fait avec la nouvelle inspection : nouveau parcours', async () => {
    await render(<ReturnArea rental={rental('en_cours')} departInspection={{ version: 2 }} {...props} />);
    expect(screen.getByText('NOUVEAU_PARCOURS_DE_RETOUR')).toBeTruthy();
    expect(screen.queryByText('ANCIEN_PARCOURS_DE_RETOUR')).toBeNull();
  });

  it('rien tant que la location n\'est pas en cours', async () => {
    for (const statut of ['confirmee', 'terminee', 'annulee']) {
      await render(<ReturnArea rental={rental(statut)} departInspection={{ version: 1 }} {...props} />);
      expect(screen.queryByText('ANCIEN_PARCOURS_DE_RETOUR')).toBeNull();
      expect(screen.queryByText('NOUVEAU_PARCOURS_DE_RETOUR')).toBeNull();
    }
  });

  it('règle pure', () => {
    expect(usesNewReturnFlow({ version: 2 })).toBe(true);
    expect(usesNewReturnFlow({ version: 1 })).toBe(false);
    expect(usesNewReturnFlow(null)).toBe(false);
    expect(usesNewReturnFlow(undefined)).toBe(false);
  });
});
