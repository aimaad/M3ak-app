/* eslint-disable import/first -- les « jest.mock » doivent précéder les imports */
import { render, screen } from '@testing-library/react-native';
import { Text } from 'react-native';

const mockState = { data: undefined as { statut: string } | null | undefined, isFetched: false, isError: false };
const mockRouter = { dismissTo: jest.fn(), back: jest.fn(), replace: jest.fn(), canGoBack: jest.fn(() => true) };
jest.mock('expo-router', () => ({ router: { dismissTo: (...a: unknown[]) => mockRouter.dismissTo(...a), back: () => mockRouter.back(), replace: (...a: unknown[]) => mockRouter.replace(...a), canGoBack: () => mockRouter.canGoBack() } }));
jest.mock('../hooks', () => ({ useRental: () => mockState }));
jest.mock('@/i18n/use-language', () => ({ useLanguage: () => ({ t: (key: string) => key }) }));
// eslint-disable-next-line @typescript-eslint/no-require-imports
jest.mock('@/components/button', () => ({ Button: ({ label }: { label: string }) => { const { Text: T } = require('react-native'); return <T>{label}</T>; } }));

import { RentalGate, statusAllowed } from '../rental-gate';

const show = () => render(<RentalGate id="r1" allowed={['confirmee', 'reservee']}><Text>contenu</Text></RentalGate>);

describe('garde des écrans de parcours (état de la location)', () => {
  beforeEach(() => { Object.assign(mockState, { data: undefined, isFetched: false, isError: false }); mockRouter.dismissTo.mockClear(); });

  it('bon état : l\'écran s\'affiche', async () => {
    mockState.data = { statut: 'confirmee' };
    await show();
    expect(screen.getByText('contenu')).toBeTruthy();
    expect(mockRouter.dismissTo).not.toHaveBeenCalled();
  });
  it('mauvais état (location déjà partie) : retour à la fiche de la location, l\'écran du parcours n\'est pas montré', async () => {
    mockState.data = { statut: 'en_cours' };
    await show();
    expect(screen.queryByText('contenu')).toBeNull();
    expect(mockRouter.dismissTo).toHaveBeenCalledWith({ pathname: '/locations/[id]', params: { id: 'r1' } });
  });
  it('chargement : un cercle, sans rediriger', async () => {
    await show();
    expect(screen.queryByText('contenu')).toBeNull();
    expect(mockRouter.dismissTo).not.toHaveBeenCalled();
  });
  it('location introuvable : un message et un bouton retour, plus de cercle infini', async () => {
    Object.assign(mockState, { data: null, isFetched: true });
    await show();
    expect(screen.getByText('locations.notFound')).toBeTruthy();
    expect(screen.getByText('common.back')).toBeTruthy();
  });
  it('erreur de chargement : message d\'erreur', async () => {
    Object.assign(mockState, { isError: true });
    await show();
    expect(screen.getByText('locations.loadError')).toBeTruthy();
  });
  it('états autorisés', () => {
    expect(statusAllowed('confirmee', ['confirmee'])).toBe(true);
    expect(statusAllowed('annulee', ['confirmee'])).toBe(false);
    expect(statusAllowed(undefined, ['confirmee'])).toBeNull();
  });
});
