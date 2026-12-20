/* eslint-disable import/first -- les « jest.mock » doivent précéder les imports */
import { Alert } from 'react-native';
import { fireEvent, render, screen } from '@testing-library/react-native';
import React from 'react';

import fr from '@/i18n/locales/fr.json';

const mockLookup = (dict: unknown, key: string): string => key.split('.').reduce<unknown>((node, part) => (node as Record<string, unknown> | undefined)?.[part], dict) as string;
const mockTranslate = (key: string, options?: Record<string, unknown>) => (mockLookup(fr, key) ?? key).replace(/\{\{(\w+)\}\}/g, (_, name) => String(options?.[name] ?? ''));

const mockPush = jest.fn();
const mockBlock = jest.fn();
const mockCallResult = jest.fn();
let mockData: unknown = null;
let mockTeam: { action: string; at: string; firstName: string | null }[] = [];

jest.mock('expo-router', () => ({ router: { push: (...a: unknown[]) => mockPush(...a) }, useIsFocused: () => true }));
jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));
jest.mock('react-native-safe-area-context', () => ({ SafeAreaView: ({ children }: { children: React.ReactNode }) => children, useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }));
jest.mock('@/i18n/use-language', () => ({ useLanguage: () => ({ language: 'fr', t: mockTranslate }) }));
jest.mock('@/features/storage/hooks', () => ({ useSignedUrl: () => ({ data: null }), usePhotoSignedUrl: () => ({ data: null }) }));
jest.mock('@react-native-async-storage/async-storage', () => ({ getItem: jest.fn(), setItem: jest.fn() }));
jest.mock('@/features/vehicles/api', () => ({ VEHICLE_PHOTOS_BUCKET: 'vehicle-photos' }));
jest.mock('@/features/rentals/tickets/api', () => ({ noteReminderCall: jest.fn(() => Promise.resolve()) }));
jest.mock('@/features/payments/add-payment-form', () => ({ AddPaymentForm: () => null }));
jest.mock('../file-pdf', () => ({ issueNonReturnZip: jest.fn() }));
jest.mock('../share-file', () => ({ shareRemoteFile: jest.fn(), shareLocalFile: jest.fn() }));
jest.mock('@/features/rentals/extension/api', () => ({ createDocumentLink: jest.fn(() => Promise.resolve({ url: 'https://x/y.pdf' })) }));
jest.mock('../notice-pdf', () => ({ issueNoticePdf: jest.fn() }));
jest.mock('../hooks', () => ({
  useLateOverview: () => ({ data: mockData, isError: false, refetch: jest.fn(), dataUpdatedAt: Date.parse('2026-12-12T12:00:00Z') }),
  useRentalTeam: () => ({ data: mockTeam }),
  useLateActions: () => ({ callResult: { mutate: mockCallResult }, messageSent: { mutate: jest.fn() }, block: { mutate: mockBlock, isPending: false }, refresh: jest.fn() }),
}));
jest.mock('react-native-reanimated', () => {
  const { View } = jest.requireActual('react-native');
  const chain: any = { duration: () => chain, easing: () => chain };
  return { __esModule: true, default: { View }, Easing: { inOut: () => ({}), quad: {} }, useReducedMotion: () => true, useSharedValue: (v: number) => ({ value: v }), useAnimatedStyle: () => ({}), withRepeat: (v: unknown) => v, withTiming: (v: unknown) => v, FadeIn: chain };
});

import { parseOverview } from '../model';
import { LateTicketScreen, type LateTicketProps } from '../late-ticket';

const raw = (over: Record<string, unknown> = {}) => parseOverview({
  rental_id: 'r1', numero: 'RES-1', display_status: 'en_retard', due_at: '2026-10-15T10:00:00Z', minutes_late: 58 * 1440, days_started: 58, mode: 'daily', tolerance: 0,
  fee_running: true, deposit_insufficient: true,
  amounts: { fee: 17400, daily: 300, per_hour: 0, days: 4, rental_total: 1200, paid: 0, balance: 1200, total_due: 18600, deposit: 3000, coverage: 16 },
  blocked: [{ id: 'r2', customer_name: 'Youssef Alami', start: '2026-12-20T09:00:00Z', end: '2026-12-24T09:00:00Z' }],
  customer: { id: 'c1', name: 'Ahmed Bennani', cin_masked: 'AB•••412', rentals: 3, previous_late: 1, address: null, blocked: false },
  can_block: true, message: null, events: [], ...over,
});

const props = (): LateTicketProps => ({
  rental: { id: 'r1', numero: 'RES-1', vehicleId: 'v1', agencyId: 'a1', dateDebutPrevue: '2026-10-11T10:00:00Z', dateFinPrevue: '2026-10-15T10:00:00Z', dureeJours: 4, dateDepartReel: '2026-10-11T10:05:00Z', carburantDepart: null, statutPaiement: 'non_paye', collectNow: 0 } as never,
  customer: { id: 'c1', nomComplet: 'Ahmed Bennani', telephone: '0661234542' } as never,
  vehicleLabel: 'DACIA LOGAN', plate: '8921 | ب | 14', vehiclePhotoPath: null, agencyName: 'Agence Test', canAddPhoto: false, canCollect: false, isOwner: true, canSeeTeam: true, latestNotice: null, returnFlow: null, agencyDetails: null,
  contract: null, contractSignedAt: null, departure: { exists: false, km: 45000, fuelEighths: 8 }, authors: [],
  onBack: jest.fn(), onStartReturn: jest.fn(), onExtend: jest.fn(), onPaymentRecorded: jest.fn(),
});

beforeEach(() => { mockPush.mockClear(); mockBlock.mockClear(); mockCallResult.mockClear(); jest.spyOn(Date, 'now').mockReturnValue(Date.parse('2026-12-12T12:00:00Z')); });
afterEach(() => jest.restoreAllMocks());

describe('billet en retard', () => {
  it('employé : pas de ligne « Équipe » ; le contrat et les documents restent affichés', async () => {
    mockData = raw();
    mockTeam = [];
    await render(<LateTicketScreen {...props()} canSeeTeam={false} />);
    expect(screen.queryByText(fr.locations.late.file.team)).toBeNull();
    expect(screen.getByText(fr.locations.late.file.noContract)).toBeTruthy();
    expect(screen.getByText(fr.locations.late.file.documents)).toBeTruthy();
  });

  it('propriétaire sans information dans le journal : « Équipe » est quand même affichée', async () => {
    mockData = raw();
    mockTeam = [];
    await render(<LateTicketScreen {...props()} />);
    expect(screen.getByText(fr.locations.late.file.team)).toBeTruthy();
    expect(screen.getByText(fr.locations.late.file.teamNone)).toBeTruthy();
  });

  it('la ligne « Équipe » montre qui a réservé et qui a remis (propriétaire / responsable)', async () => {
    mockData = raw();
    mockTeam = [{ action: 'rental_created', at: '2026-10-11T09:00:00Z', firstName: 'Youssef' }, { action: 'rental_started', at: '2026-10-11T10:00:00Z', firstName: 'Imad' }, { action: 'payment_recorded', at: '2026-10-11T10:05:00Z', firstName: 'Imad' }];
    await render(<LateTicketScreen {...props()} />);
    expect(screen.getByText(fr.locations.late.file.team)).toBeTruthy();
    // Visible sans toucher la tuile : qui a réservé, qui a remis, qui a encaissé.
    expect(screen.getByText('Réservée par Youssef')).toBeTruthy();
    expect(screen.getByText('Remise par Imad')).toBeTruthy();
    expect(screen.getByText('Encaissé par Imad')).toBeTruthy();
    mockTeam = [];
  });

  it('affiche le retard une fois, le nom complet et les montants du mode « par jour »', async () => {
    mockData = raw();
    await render(<LateTicketScreen {...props()} />);
    expect(screen.getAllByText('Ahmed Bennani').length).toBeGreaterThan(0);
    expect(screen.getByText('58')).toBeTruthy();
    expect(screen.getByText('17 400')).toBeTruthy();
    expect(screen.getByText('18 600')).toBeTruthy();
  });

  it('sans droit sur les montants : aucun chiffre d\'argent', async () => {
    mockData = raw({ amounts: null });
    await render(<LateTicketScreen {...props()} />);
    expect(screen.getByText(fr.locations.late.cost.running)).toBeTruthy();
    expect(screen.queryByText('17 400')).toBeNull();
    expect(screen.queryByText('18 600')).toBeNull();
    expect(screen.queryByText(/3 000/)).toBeNull();
  });

  it('mode « ne pas facturer » : pas de frais de retard, seulement le dû et la caution', async () => {
    mockData = raw({ mode: 'none', amounts: { fee: 0, daily: 300, per_hour: 0, days: 4, rental_total: 1200, paid: 0, balance: 1200, total_due: 1200, deposit: 3000, coverage: 100 } });
    await render(<LateTicketScreen {...props()} />);
    expect(screen.queryByText(fr.locations.late.cost.feeTile)).toBeNull();
    expect(screen.getByText(fr.locations.late.cost.dueTile)).toBeTruthy();
    expect(screen.queryByText(fr.locations.late.cost.totalTile)).toBeNull();
  });

  it('affiche la réservation bloquée et ouvre sa fiche', async () => {
    mockData = raw();
    await render(<LateTicketScreen {...props()} />);
    await fireEvent.press(screen.getByText('Bloque la réservation de Youssef A.'));
    expect(mockPush).toHaveBeenCalledWith({ pathname: '/locations/[id]', params: { id: 'r2' } });
  });

  it('interrupteur « Bloquer ce client » : demande confirmation, puis appelle le serveur', async () => {
    mockData = raw();
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
    await render(<LateTicketScreen {...props()} />);
    await fireEvent(screen.getByLabelText(fr.locations.late.client.blockTitle), 'valueChange', true);
    expect(mockBlock).not.toHaveBeenCalled();
    const buttons = alert.mock.calls[0][2] as { text: string; onPress?: () => void }[];
    expect(alert.mock.calls[0][0]).toContain('Ahmed Bennani');
    buttons.find((b) => b.text === fr.locations.late.client.blockConfirmYes)?.onPress?.();
    expect(mockBlock).toHaveBeenCalledWith({ customerId: 'c1', blocked: true }, expect.anything());
    alert.mockRestore();
  });

  it('mise en demeure déjà établie : son numéro et « Voir » sont sur le billet, sans passer par Documents', async () => {
    mockData = raw({ events: [{ action: 'rental_late_notice', at: '2026-10-20T10:00:00Z', first_name: 'Imad' }] });
    await render(<LateTicketScreen {...props()} latestNotice={{ id: 'd1', n: 2 }} />);
    expect(screen.getByText(/n°2 · établie/)).toBeTruthy();
    expect(screen.getAllByText(fr.locations.late.ladder.show).length).toBeGreaterThan(0);
  });

  it('débloquer demande aussi confirmation', async () => {
    mockData = raw({ customer: { id: 'c1', name: 'Ahmed Bennani', cin_masked: 'AB•••412', rentals: 3, previous_late: 1, address: null, blocked: true } });
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
    await render(<LateTicketScreen {...props()} />);
    await fireEvent(screen.getByLabelText(fr.locations.late.client.blockTitle), 'valueChange', false);
    expect(mockBlock).not.toHaveBeenCalled();
    const buttons = alert.mock.calls[0][2] as { text: string; onPress?: () => void }[];
    buttons.find((b) => b.text === fr.locations.late.client.unblockConfirmYes)?.onPress?.();
    expect(mockBlock).toHaveBeenCalledWith({ customerId: 'c1', blocked: false }, expect.anything());
    alert.mockRestore();
  });

  it('le client est dans le billet, au-dessus de « Que faire ? », et ses documents sont accessibles', async () => {
    mockData = raw();
    const view = await render(<LateTicketScreen {...props()} />);
    const text = JSON.stringify(view.toJSON());
    expect(text.indexOf(fr.locations.late.client.open)).toBeGreaterThan(-1);
    expect(text.indexOf(fr.locations.late.client.open)).toBeLessThan(text.indexOf(fr.locations.late.ladder.title));
    await fireEvent.press(screen.getByText(fr.locations.late.client.open));
    expect(mockPush).toHaveBeenCalledWith({ pathname: '/clients/[id]', params: { id: 'c1' } });
  });

  it('l\'historique est une feuille ouverte par l\'icône en haut, fermée par la croix', async () => {
    mockData = raw({ events: [{ action: 'rental_late_notice', at: '2026-10-20T10:00:00Z', first_name: 'Imad' }] });
    await render(<LateTicketScreen {...props()} />);
    expect(screen.queryByLabelText(fr.locations.late.history.close)).toBeNull();
    await fireEvent.press(screen.getByLabelText(fr.locations.late.history.open));
    expect(screen.getAllByLabelText(fr.locations.late.history.close).length).toBeGreaterThan(0);
    expect(screen.getByText('Mise en demeure établie')).toBeTruthy();
    await fireEvent.press(screen.getAllByLabelText(fr.locations.late.history.close)[1]);
    expect(screen.queryByLabelText(fr.locations.late.history.close)).toBeNull();
  });

  it('plus de menu ⋯ : une icône BIBIP ouvre le chat, et la voiture a sa fiche', async () => {
    mockData = raw();
    await render(<LateTicketScreen {...props()} />);
    expect(screen.queryByLabelText(fr.locations.late.menuLabel)).toBeNull();
    await fireEvent.press(screen.getByLabelText(fr.locations.late.menuAsk));
    expect(mockPush).toHaveBeenCalledWith(expect.objectContaining({ pathname: '/chat/[id]' }));
    await fireEvent.press(screen.getByText(fr.locations.late.vehicle.open));
    expect(mockPush).toHaveBeenCalledWith({ pathname: '/flotte/[id]', params: { id: 'v1' } });
  });

  it("l'étape 3 est visible dans l'échelle", async () => {
    mockData = raw();
    await render(<LateTicketScreen {...props()} />);
    expect(screen.getAllByText(fr.locations.late.ladder.prepare).length).toBe(2);
  });
});
