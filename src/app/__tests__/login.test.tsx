/* eslint-disable import/first -- les « jest.mock » doivent précéder les imports */
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { act } from 'react';
import { Keyboard } from 'react-native';

const mockPush = jest.fn();
const mockSignIn = jest.fn();
jest.mock('expo-router', () => ({ router: { push: (...a: unknown[]) => mockPush(...a) }, Redirect: () => null }));
jest.mock('@/features/auth/session-context', () => ({ useSession: () => ({ session: null }) }));
jest.mock('@/features/auth/api', () => ({ signInWithEmail: (...a: unknown[]) => mockSignIn(...a) }));
jest.mock('@/lib/user-errors', () => ({ friendlyErrorKey: () => 'auth.invalidCredentials' }));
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
jest.mock('@/components/logo', () => ({ Logo: () => null }));

import LoginScreen from '../login';

beforeEach(() => {
  mockPush.mockClear();
  mockSignIn.mockReset();
});

describe('page de connexion', () => {
  it('le bouton « Se connecter » attend l\'e-mail et le mot de passe', async () => {
    await render(<LoginScreen />);
    await fireEvent.press(screen.getByText('Se connecter'));
    expect(mockSignIn).not.toHaveBeenCalled();
    await fireEvent.changeText(screen.getByTestId('login-email'), '  agence@exemple.ma ');
    await fireEvent.changeText(screen.getByTestId('login-password'), 'secret12');
    await fireEvent.press(screen.getByText('Se connecter'));
    await waitFor(() => expect(mockSignIn).toHaveBeenCalledWith('agence@exemple.ma', 'secret12'));
  });

  it('l\'œil affiche puis masque le mot de passe', async () => {
    await render(<LoginScreen />);
    expect(screen.getByTestId('login-password').props.secureTextEntry).toBe(true);
    await fireEvent.press(screen.getByLabelText('Afficher le mot de passe'));
    expect(screen.getByTestId('login-password').props.secureTextEntry).toBe(false);
    await fireEvent.press(screen.getByLabelText('Masquer le mot de passe'));
    expect(screen.getByTestId('login-password').props.secureTextEntry).toBe(true);
  });

  it('un échec affiche un message clair (jamais un code technique)', async () => {
    mockSignIn.mockRejectedValueOnce(new Error('Invalid login credentials'));
    jest.spyOn(console, 'error').mockImplementation(() => undefined);
    await render(<LoginScreen />);
    await fireEvent.changeText(screen.getByTestId('login-email'), 'a@b.ma');
    await fireEvent.changeText(screen.getByTestId('login-password'), 'mauvais');
    await fireEvent.press(screen.getByText('Se connecter'));
    expect(await screen.findByText('E-mail ou mot de passe incorrect.')).toBeTruthy();
  });

  it('mot de passe oublié et création de compte ouvrent les bons écrans', async () => {
    await render(<LoginScreen />);
    await fireEvent.press(screen.getByText('Mot de passe oublié ?'));
    expect(mockPush).toHaveBeenCalledWith('/mot-de-passe-oublie');
    await fireEvent.press(screen.getByText('Créer un compte'));
    expect(mockPush).toHaveBeenCalledWith('/signup');
  });

  it('l\'ouverture puis la fermeture du clavier ne retire ni ne recompose le formulaire', async () => {
    const handlers: Record<string, (event: unknown) => void> = {};
    const spy = jest.spyOn(Keyboard, 'addListener').mockImplementation(((name: string, handler: (event: unknown) => void) => {
      handlers[name] = handler;
      return { remove: jest.fn() };
    }) as unknown as typeof Keyboard.addListener);
    await render(<LoginScreen />);
    await fireEvent(screen.getByTestId('login-email'), 'focus');
    await act(async () => {
      for (const name of ['keyboardDidShow', 'keyboardWillShow']) handlers[name]?.({ endCoordinates: { height: 300 } });
    });
    expect(screen.getByTestId('login-email')).toBeTruthy();
    expect(screen.getByTestId('login-password')).toBeTruthy();
    expect(screen.getByText('Se connecter')).toBeTruthy();
    await act(async () => {
      for (const name of ['keyboardDidHide', 'keyboardWillHide']) handlers[name]?.({});
    });
    expect(screen.getByText('Connexion')).toBeTruthy();
    spy.mockRestore();
  });
});
