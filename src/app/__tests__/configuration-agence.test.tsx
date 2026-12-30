import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { Text as MockText } from 'react-native';

import ConfigurationAgenceScreen from '../configuration-agence';

const mockUpdate = jest.fn().mockResolvedValue(undefined);
const mockReplace = jest.fn();

jest.mock('expo-router', () => ({ Redirect: () => null, router: { replace: (...args: unknown[]) => mockReplace(...args) } }));
jest.mock('@/i18n/use-language', () => ({
  useLanguage: () => ({ language: 'fr', changeLanguage: jest.fn(), t: (key: string) => key }),
}));
jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }));
jest.mock('react-native-svg', () => {
  const Stub = ({ children }: { children?: React.ReactNode }) => children ?? null;
  return { __esModule: true, default: Stub, Defs: Stub, LinearGradient: Stub, RadialGradient: Stub, Stop: Stub, Rect: Stub, Ellipse: Stub };
});
jest.mock('@/components/logo', () => ({ Logo: () => null }));
jest.mock('@/features/auth/session-context', () => ({ useSession: () => ({ session: { user: { email: 'contact@atlas.ma' } } }) }));
jest.mock('@/features/agency/logo-field', () => ({ LogoField: () => <MockText>logo-field</MockText> }));
jest.mock('@/features/auth/api', () => ({ signOut: jest.fn().mockResolvedValue(undefined) }));
jest.mock('@/features/agency/hooks', () => ({
  useMyAgency: () => ({ isSuccess: true, data: { agencyId: 'a1', role: 'owner' } }),
  useAgencyDetails: () => ({
    isSuccess: true,
    data: { nom: '', ville: '', telephone: '', email: '', adresse: '', raisonSociale: null, pays: 'MA', devise: 'MAD' },
  }),
  useUpdateAgencyDetails: () => ({ mutateAsync: mockUpdate, isPending: false }),
}));

describe('configuration de l’agence', () => {
  it('présentation, puis étapes avec les champs de la connexion, puis enregistrement', async () => {
    await render(<ConfigurationAgenceScreen />);
    await fireEvent.press(screen.getByText('agencySetup.start'));

    expect(screen.getByText('logo-field')).toBeTruthy(); // logo facultatif, à l'étape « Votre agence »
    await fireEvent.press(screen.getByText('agencySetup.next')); // champs vides : refusé
    expect(screen.getAllByText('agencySetup.errors.required').length).toBeGreaterThan(0);

    await fireEvent.changeText(screen.getByTestId('setup-nom'), 'Atlas Cars');
    await fireEvent.changeText(screen.getByTestId('setup-ville'), 'Casablanca');
    await fireEvent.press(screen.getByText('agencySetup.next'));
    expect(screen.queryByText('logo-field')).toBeNull(); // pas de logo aux étapes suivantes
    await fireEvent.changeText(screen.getByTestId('setup-telephone'), '0661234567');
    expect(screen.getByTestId('setup-email').props.value).toBe('contact@atlas.ma'); // prérempli avec l'e-mail du compte
    await fireEvent.press(screen.getByText('agencySetup.next'));
    await fireEvent.changeText(screen.getByTestId('setup-adresse'), '12 rue Zerktouni');
    await fireEvent.press(screen.getByText('agencySetup.finish'));

    await waitFor(() => expect(mockUpdate).toHaveBeenCalled());
    expect(mockUpdate.mock.calls[0][0].input).toMatchObject({ nom: 'Atlas Cars', ville: 'Casablanca', telephone: '0661234567', email: 'contact@atlas.ma', adresse: '12 rue Zerktouni' });
    await waitFor(() => expect(screen.getByText('agencySetup.goOn')).toBeTruthy());
    await fireEvent.press(screen.getByText('agencySetup.goOn'));
    expect(mockReplace).toHaveBeenCalledWith('/accueil');
  });
});
