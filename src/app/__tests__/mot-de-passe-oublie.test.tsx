/* eslint-disable import/first -- les « jest.mock » doivent précéder les imports */
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';

const mockRequest = jest.fn();
const mockReset = jest.fn();
const mockReplace = jest.fn();
jest.mock('expo-router', () => ({ router: { replace: (...a: unknown[]) => mockReplace(...a), push: jest.fn() } }));
jest.mock('@/features/auth/api', () => ({
  requestPasswordReset: (...a: unknown[]) => mockRequest(...a),
  resetPasswordWithCode: (...a: unknown[]) => mockReset(...a),
}));
jest.mock('@/lib/navigation', () => ({ safeBack: jest.fn() }));
jest.mock('@/lib/user-errors', () => ({ friendlyErrorKey: () => 'auth.forgot.sendError' }));
jest.mock('@/i18n/use-language', () => {
  const dict = require('../../i18n/locales/fr.json');
  const get = (key: string) => key.split('.').reduce((node: unknown, part) => (node as Record<string, unknown> | undefined)?.[part], dict) as string | undefined;
  return { useLanguage: () => ({ language: 'fr', changeLanguage: jest.fn(), t: (key: string) => get(key) ?? key }) };
});
jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }));
jest.mock('react-native-svg', () => {
  const Stub = () => null;
  return { __esModule: true, default: Stub, Svg: Stub, Circle: Stub, Path: Stub, Line: Stub, Defs: Stub, LinearGradient: Stub, RadialGradient: Stub, Stop: Stub, Rect: Stub, Ellipse: Stub };
});

import ForgotPasswordScreen from '../mot-de-passe-oublie';

beforeEach(() => {
  mockRequest.mockReset();
  mockReset.mockReset();
  mockReplace.mockClear();
});

describe('page mot de passe oublié', () => {
  it('refuse une adresse e-mail non valable sans appeler le serveur', async () => {
    await render(<ForgotPasswordScreen />);
    await fireEvent.changeText(screen.getByTestId('forgot-email'), 'pas-un-email');
    await fireEvent.press(screen.getByText('Envoyer le code'));
    expect(await screen.findByText('Entrez une adresse e-mail valide.')).toBeTruthy();
    expect(mockRequest).not.toHaveBeenCalled();
  });

  it('envoie le code puis passe à l\'étape du nouveau mot de passe', async () => {
    mockRequest.mockResolvedValueOnce(undefined);
    await render(<ForgotPasswordScreen />);
    await fireEvent.changeText(screen.getByTestId('forgot-email'), 'agence@exemple.ma');
    await fireEvent.press(screen.getByText('Envoyer le code'));
    await waitFor(() => expect(mockRequest).toHaveBeenCalledWith('agence@exemple.ma'));
    expect(await screen.findByTestId('forgot-code')).toBeTruthy();
    expect(screen.getByTestId('forgot-password')).toBeTruthy();
    expect(screen.getByTestId('forgot-confirm')).toBeTruthy();
  });

  it('un code incorrect affiche un message clair et ne change rien côté serveur', async () => {
    mockRequest.mockResolvedValueOnce(undefined);
    await render(<ForgotPasswordScreen />);
    await fireEvent.changeText(screen.getByTestId('forgot-email'), 'agence@exemple.ma');
    await fireEvent.press(screen.getByText('Envoyer le code'));
    await screen.findByTestId('forgot-code');
    await fireEvent.changeText(screen.getByTestId('forgot-code'), '12');
    await fireEvent.press(screen.getByText('Changer le mot de passe'));
    expect(await screen.findByText('Code incorrect ou expiré. Réessayez ou renvoyez un nouveau code.')).toBeTruthy();
    expect(mockReset).not.toHaveBeenCalled();
  });
});
