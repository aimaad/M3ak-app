import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';

import ReturnSettlementScreen from '../../../app/retour/[id]/retenue';

/* eslint-disable @typescript-eslint/no-require-imports */
const mockLine = jest.fn();
const mockState = {
  role: 'employee' as 'owner' | 'employee',
  employeesCanValidate: true,
  settlement: null as unknown,
};

jest.mock('react-native-reanimated', () => {
  const { View } = require('react-native');
  return { __esModule: true, default: { View, createAnimatedComponent: (c: unknown) => c }, useSharedValue: (v: number) => ({ value: v }), useAnimatedStyle: () => ({}), useReducedMotion: () => true, withSpring: (v: number) => v, withTiming: (v: number) => v, withRepeat: (v: number) => v, withSequence: (v: number) => v, cancelAnimation: () => undefined, Easing: { linear: 0, inOut: () => 0, ease: 0 } };
});
jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));
jest.mock('expo-camera', () => ({ CameraView: () => null, useCameraPermissions: () => [{ granted: true }, jest.fn()] }));
jest.mock('expo-image-manipulator', () => ({}));
jest.mock('expo-router', () => ({ router: { push: jest.fn() }, Stack: { Screen: () => null }, useLocalSearchParams: () => ({ id: 'r1' }) }));
jest.mock('expo-print', () => ({ printToFileAsync: jest.fn() }));
jest.mock('react-native-safe-area-context', () => ({ SafeAreaView: ({ children }: { children: React.ReactNode }) => { const { View } = require('react-native'); return <View>{children}</View>; } }));
jest.mock('@/i18n/use-language', () => ({ useLanguage: () => ({ t: (key: string, options?: Record<string, unknown>) => (options ? `${key}${JSON.stringify(options)}` : key), language: 'fr' }) }));
jest.mock('@/features/agency/hooks', () => ({ useMyAgency: () => ({ data: { role: mockState.role, agencyId: 'a1', agencyName: 'Agence' } }) }));
jest.mock('@/features/rentals/hooks', () => ({
  useRental: () => ({ isFetched: true, data: { id: 'r1', statut: 'en_cours', agencyId: 'a1', numero: 'RES-1', vehicleId: 'v1', customerId: 'c1', cautionMontant: 1000, dateDebutPrevue: '2026-11-01', dateFinPrevue: '2026-11-05' } }),
  useDeparturePolicy: () => ({ data: { employeesCanValidateRetenue: mockState.employeesCanValidate } }),
}));
jest.mock('@/features/vehicles/hooks', () => ({ useVehicle: () => ({ data: { marque: 'Dacia', modele: 'Logan', immatriculation: '1-A-1' } }) }));
jest.mock('@/features/customers/hooks', () => ({ useCustomer: () => ({ data: { nomComplet: 'Client Un', telephone: '0661' } }) }));
jest.mock('@/features/deposits/hooks', () => ({ useDeposit: () => ({ data: { montantBloque: 1000 } }) }));
jest.mock('@/features/departure/hooks', () => ({ useRetourInspection: () => ({ data: { id: 'i2', version: 2, etat: 'analysee', statut: 'terminee', skipped: false } }), useDepartInspection: () => ({ data: null }) }));
jest.mock('@/features/departure/api', () => ({ toInspectionState: () => ({ kind: 'validated' }) }));
jest.mock('@/features/vehicles/detail/names', () => ({ displayName: () => 'Dacia Logan' }));
jest.mock('@/features/inspections/v2-api', () => ({ listFindings: jest.fn().mockResolvedValue([]) }));
jest.mock('@/features/storage/api', () => ({ uploadFile: jest.fn() }));
jest.mock('@/features/signatures/api', () => ({ saveSettlementSignature: jest.fn() }));
jest.mock('@/features/signatures/signature-pad', () => ({ SignaturePad: () => null }));
jest.mock('@/features/return/api', () => ({ createReportLink: jest.fn(), loadBeforeAfter: jest.fn().mockResolvedValue({ before: null, after: null }), setSettlementReport: jest.fn() }));
jest.mock('@/features/return/hooks', () => ({
  useSettlement: () => ({ data: mockState.settlement, isFetched: true }),
  useSettlementActions: () => ({ compute: { mutate: jest.fn() }, line: { mutateAsync: mockLine, isPending: false }, sign: { mutateAsync: jest.fn(), isPending: false }, validate: { mutateAsync: jest.fn(), isPending: false } }),
}));
/* eslint-enable @typescript-eslint/no-require-imports */

const line = (patch: Record<string, unknown>) => ({ id: 'l1', kind: 'dommage', label: 'portiere_arriere_droit:rayure:grave', basis: 'tariff:portiere:rayure:grave:800:1.3:signed', findingId: 'f1', amount: 1050, adjustedFrom: null, adjustReason: null, adjustReasonCode: null, removed: false, removedReasonCode: null, enabled: true, uncertain: false, enabledReason: null, ...patch });
const settlement = (lines: unknown[], patch: Record<string, unknown> = {}) => ({ id: 's1', depositId: 'd1', totalRetained: 1050, totalReturned: 0, amountDue: 0, departureMissing: false, validatedAt: null, clientSignedAt: null, lines, ...patch });

describe('écran « Retenue sur la caution » (employé et propriétaire)', () => {
  beforeEach(() => { mockLine.mockReset().mockResolvedValue(undefined); mockState.role = 'employee'; mockState.employeesCanValidate = true; });

  it('employé, réglage activé : voit le détail (base de calcul signée), la preuve, et Accepter / Modifier / Retirer', async () => {
    mockState.settlement = settlement([line({})]);
    await render(<ReturnSettlementScreen />);
    expect(screen.getByText('retour.retenue.title')).toBeTruthy();
    expect(screen.getByText(/retour\.basis\.tariffSigned/)).toBeTruthy();
    expect(screen.getByText('retour.retenue.proof')).toBeTruthy();
    expect(screen.getByText(/retour\.retenue\.accept/)).toBeTruthy();
    expect(screen.getByText('retour.retenue.modify')).toBeTruthy();
    expect(screen.getByText('retour.retenue.removeLine')).toBeTruthy();
    expect(screen.queryByText('retour.etat.sentToManager')).toBeNull();
  });

  it('employé, réglage désactivé : aucun montant, le constat part chez le propriétaire', async () => {
    mockState.employeesCanValidate = false;
    mockState.settlement = settlement([line({})]);
    await render(<ReturnSettlementScreen />);
    expect(screen.getByText('retour.etat.sentToManager')).toBeTruthy();
    expect(screen.queryByText('retour.retenue.title')).toBeNull();
    expect(screen.queryByText('retour.retenue.modify')).toBeNull();
  });

  it('retirer une ligne : la raison est obligatoire (le bouton reste grisé tant qu\'elle manque), puis l\'action part avec le code de la raison', async () => {
    mockState.settlement = settlement([line({})]);
    await render(<ReturnSettlementScreen />);
    await fireEvent.press(screen.getByText('retour.retenue.removeLine'));
    const save = screen.getByText('retour.retenue.save');
    await fireEvent.press(save);
    expect(mockLine).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByText('retour.reasons.client_fidele'));
    await fireEvent.press(screen.getByText('retour.retenue.save'));
    await waitFor(() => expect(mockLine).toHaveBeenCalledWith(expect.objectContaining({ lineId: 'l1', action: 'remove', reasonCode: 'client_fidele' })));
  });

  it('modifier : jamais au-dessus du montant calculé ; « autre » exige un texte', async () => {
    mockState.settlement = settlement([line({})]);
    await render(<ReturnSettlementScreen />);
    await fireEvent.press(screen.getByText('retour.retenue.modify'));
    expect(screen.getByText(/retour\.retenue\.maxAmount/)).toBeTruthy();
    await fireEvent.changeText(screen.getByPlaceholderText('retour.retenue.amount'), '2000');
    await fireEvent.press(screen.getByText('retour.reasons.geste_commercial'));
    await fireEvent.press(screen.getByText('retour.retenue.save'));
    expect(mockLine).not.toHaveBeenCalled();
    await fireEvent.changeText(screen.getByPlaceholderText('retour.retenue.amount'), '750');
    await fireEvent.press(screen.getByText('retour.reasons.autre'));
    await fireEvent.press(screen.getByText('retour.retenue.save'));
    expect(mockLine).not.toHaveBeenCalled();
    await fireEvent.changeText(screen.getByPlaceholderText('retour.retenue.reasonTextRequired'), 'client très gentil');
    await fireEvent.press(screen.getByText('retour.retenue.save'));
    await waitFor(() => expect(mockLine).toHaveBeenCalledWith(expect.objectContaining({ lineId: 'l1', action: 'adjust', amount: 750, reasonCode: 'autre', reasonText: 'client très gentil' })));
  });

  it('une ligne modifiée montre l\'ancien et le nouveau montant avec sa raison ; une ligne retirée aussi', async () => {
    mockState.settlement = settlement([line({ adjustedFrom: 1050, amount: 750, adjustReasonCode: 'client_fidele', adjustReason: 'client_fidele' }), line({ id: 'l2', kind: 'carburant', label: '', basis: 'fuel:12.5:15.00', findingId: null, amount: 187.5, enabled: false, removed: true, removedReasonCode: 'geste_commercial', enabledReason: 'geste_commercial' })]);
    await render(<ReturnSettlementScreen />);
    expect(screen.getByText(/retour\.retenue\.adjusted.*client_fidele/)).toBeTruthy();
    expect(screen.getByText(/retour\.retenue\.removedLine.*geste_commercial/)).toBeTruthy();
  });

  it('retenue validée : plus aucune action possible (définitif)', async () => {
    mockState.settlement = settlement([line({})], { validatedAt: '2026-11-28T10:00:00Z', clientSignedAt: '2026-11-28T09:59:00Z' });
    await render(<ReturnSettlementScreen />);
    expect(screen.queryByText('retour.retenue.modify')).toBeNull();
    expect(screen.queryByText('retour.retenue.removeLine')).toBeNull();
    expect(screen.getByText(/retour\.retenue\.validated/)).toBeTruthy();
  });

  it('le propriétaire voit les mêmes écrans', async () => {
    mockState.role = 'owner';
    mockState.settlement = settlement([line({})]);
    await render(<ReturnSettlementScreen />);
    expect(screen.getByText('retour.retenue.modify')).toBeTruthy();
  });
});
