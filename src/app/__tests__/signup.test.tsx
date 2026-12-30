/* eslint-disable import/first -- les « jest.mock » doivent précéder les imports */
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';

const mockSignUp = jest.fn();
const mockVerify = jest.fn();
const mockReplace = jest.fn();
jest.mock('expo-router', () => ({ router: { replace: (...a: unknown[]) => mockReplace(...a), push: jest.fn() }, Redirect: () => null }));
jest.mock('@/features/auth/session-context', () => ({ useSession: () => ({ session: null }) }));
jest.mock('@/features/auth/api', () => ({
  signUpWithEmail: (...a: unknown[]) => mockSignUp(...a),
  verifySignupCode: (...a: unknown[]) => mockVerify(...a),
  resendSignupCode: jest.fn(),
}));
jest.mock('@/lib/navigation', () => ({ safeBack: jest.fn() }));
jest.mock('@/lib/user-errors', () => ({ userErrorMessage: () => 'Une erreur est survenue. Réessayez.' }));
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

import SignupScreen from '../signup';

beforeEach(() => {
  mockSignUp.mockReset();
  mockVerify.mockReset();
  mockReplace.mockClear();
});

async function fillValid() {
  await fireEvent.changeText(screen.getByTestId('signup-prenom'), 'Salma');
  await fireEvent.changeText(screen.getByTestId('signup-nom'), 'Alaoui');
  await fireEvent.changeText(screen.getByTestId('signup-email'), '  salma@exemple.ma ');
  await fireEvent.changeText(screen.getByTestId('signup-password'), 'secret12');
  await fireEvent.changeText(screen.getByTestId('signup-confirm'), 'secret12');
}

describe('page création de compte', () => {
  it('un formulaire incomplet affiche les messages sous les champs et n\'appelle pas le serveur', async () => {
    await render(<SignupScreen />);
    await fireEvent.press(screen.getByText('Créer mon compte'));
    expect((await screen.findAllByText('Ce champ est obligatoire.')).length).toBeGreaterThan(0);
    expect(mockSignUp).not.toHaveBeenCalled();
  });

  it('deux mots de passe différents sont refusés', async () => {
    await render(<SignupScreen />);
    await fillValid();
    await fireEvent.changeText(screen.getByTestId('signup-confirm'), 'autre123');
    await fireEvent.press(screen.getByText('Créer mon compte'));
    expect(await screen.findByText('Les mots de passe ne correspondent pas.')).toBeTruthy();
    expect(mockSignUp).not.toHaveBeenCalled();
  });

  it('un formulaire valide crée le compte (e-mail nettoyé) puis demande le code reçu par e-mail', async () => {
    mockSignUp.mockResolvedValueOnce(false);
    await render(<SignupScreen />);
    await fillValid();
    await fireEvent.press(screen.getByText('Créer mon compte'));
    await waitFor(() => expect(mockSignUp).toHaveBeenCalledWith('salma@exemple.ma', 'secret12', { prenom: 'Salma', nom: 'Alaoui' }));
    expect(await screen.findByTestId('signup-code')).toBeTruthy();
  });

  it('un code incorrect affiche un message clair', async () => {
    mockSignUp.mockResolvedValueOnce(false);
    await render(<SignupScreen />);
    await fillValid();
    await fireEvent.press(screen.getByText('Créer mon compte'));
    await screen.findByTestId('signup-code');
    await fireEvent.changeText(screen.getByTestId('signup-code'), '12');
    await fireEvent.press(screen.getByText('Vérifier'));
    expect(await screen.findByText('Code incorrect ou expiré. Réessayez ou renvoyez un nouveau code.')).toBeTruthy();
    expect(mockVerify).not.toHaveBeenCalled();
  });

  it('« Se connecter » ramène à la connexion', async () => {
    await render(<SignupScreen />);
    await fireEvent.press(screen.getByText('Se connecter'));
    expect(mockReplace).toHaveBeenCalledWith('/login');
  });
});
