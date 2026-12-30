/* eslint-disable import/first -- les « jest.mock » doivent précéder les imports */
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';

const mockRedeem = jest.fn();
const mockReplace = jest.fn();
const mockSignOut = jest.fn();
jest.mock('expo-router', () => ({ router: { replace: (...a: unknown[]) => mockReplace(...a), push: jest.fn() }, Redirect: () => null }));
jest.mock('@/features/auth/session-context', () => ({
  useSession: () => ({ session: { user: { email: 'salma@exemple.ma', user_metadata: { prenom: 'Salma', nom: 'Alaoui' } } } }),
}));
jest.mock('@/features/auth/api', () => ({ saveMyNames: jest.fn(), signOut: (...a: unknown[]) => mockSignOut(...a) }));
jest.mock('@/features/agency/hooks', () => ({
  useMyAgency: () => ({ data: null }),
  useRedeemInvite: () => ({ mutateAsync: (...a: unknown[]) => mockRedeem(...a), isPending: false }),
}));
jest.mock('@/lib/user-errors', () => ({
  errorReference: () => null,
  friendlyErrorKey: () => 'errors.none',
  userErrorMessage: () => 'Une erreur est survenue.',
}));
jest.mock('@/features/agency/invite-errors', () => ({ inviteErrorKey: () => 'onboarding.errors.required' }));
jest.mock('@/i18n/use-language', () => {
  const dict = require('../../i18n/locales/fr.json');
  const get = (key: string) => key.split('.').reduce((node: unknown, part) => (node as Record<string, unknown> | undefined)?.[part], dict) as string | undefined;
  return { useLanguage: () => ({ language: 'fr', changeLanguage: jest.fn(), t: (key: string, o?: Record<string, string>) => (get(key) ?? key).replace('{{email}}', o?.email ?? '') }) };
});
jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }));
jest.mock('react-native-svg', () => {
  const Stub = () => null;
  return { __esModule: true, default: Stub, Svg: Stub, Circle: Stub, Path: Stub, Line: Stub, Defs: Stub, LinearGradient: Stub, RadialGradient: Stub, Stop: Stub, Rect: Stub, Ellipse: Stub };
});
jest.mock('@/components/logo', () => ({ Logo: () => null }));

import OnboardingScreen from '../onboarding';

beforeEach(() => {
  mockRedeem.mockReset();
  mockReplace.mockClear();
  mockSignOut.mockClear();
});

describe('page code d\'invitation', () => {
  it('un code incomplet affiche un message et n\'appelle pas le serveur', async () => {
    await render(<OnboardingScreen />);
    await fireEvent.changeText(screen.getByTestId('onboarding-code'), 'ABCD');
    await fireEvent.press(screen.getByText('Rejoindre l\'agence'));
    expect(await screen.findByText('Remplissez les champs obligatoires.')).toBeTruthy();
    expect(mockRedeem).not.toHaveBeenCalled();
  });

  it('le code saisi est mis en forme par blocs de 4 puis envoyé normalisé', async () => {
    mockRedeem.mockResolvedValueOnce(undefined);
    await render(<OnboardingScreen />);
    await fireEvent.changeText(screen.getByTestId('onboarding-code'), 'abcdefghjk23');
    expect(screen.getByTestId('onboarding-code').props.value).toBe('ABCD-EFGH-JK23');
    await fireEvent.press(screen.getByText('Rejoindre l\'agence'));
    await waitFor(() => expect(mockRedeem).toHaveBeenCalledWith('ABCDEFGHJK23'));
    await waitFor(() => expect(mockReplace).toHaveBeenCalledWith('/accueil'));
  });

  it('affiche l\'adresse connectée et permet de se déconnecter', async () => {
    await render(<OnboardingScreen />);
    expect(screen.getByText(/salma@exemple\.ma/)).toBeTruthy();
    await fireEvent.press(screen.getByText('Déconnexion'));
    expect(mockSignOut).toHaveBeenCalled();
  });
});
