/* eslint-disable import/first -- les « jest.mock » doivent précéder les imports */
import { fireEvent, render, screen } from '@testing-library/react-native';
import React from 'react';

import fr from '@/i18n/locales/fr.json';

const mockLookup = (dict: unknown, key: string): string => key.split('.').reduce<unknown>((node, part) => (node as Record<string, unknown> | undefined)?.[part], dict) as string;
const mockTranslate = (key: string, options?: Record<string, unknown>) => (mockLookup(fr, key) ?? key).replace(/\{\{(\w+)\}\}/g, (_, name) => String(options?.[name] ?? ''));

const mockPush = jest.fn();
jest.mock('expo-router', () => ({ router: { push: (...a: unknown[]) => mockPush(...a) } }));
jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));
jest.mock('react-native-svg', () => {
  const { View } = jest.requireActual('react-native');
  const Mock = (props: Record<string, unknown>) => <View {...props} />;
  return { __esModule: true, default: Mock, Circle: Mock, Line: Mock };
});
jest.mock('@/i18n/use-language', () => ({ useLanguage: () => ({ language: 'fr', t: mockTranslate }) }));
jest.mock('@/features/storage/hooks', () => ({ useSignedUrl: () => ({ data: null }) }));
jest.mock('@react-native-async-storage/async-storage', () => ({ getItem: jest.fn(), setItem: jest.fn() }));
jest.mock('@/features/vehicles/api', () => ({ VEHICLE_PHOTOS_BUCKET: 'vehicle-photos' }));
jest.mock('../api', () => ({ noteReminderCall: jest.fn() }));
jest.mock('react-native-reanimated', () => { const { View } = jest.requireActual('react-native'); const chain: any = { duration: () => chain, easing: () => chain }; return { __esModule: true, default: { View }, Easing: { bezier: () => ({}) }, FadeIn: chain, LinearTransition: chain, useReducedMotion: () => true }; });

import type { TicketRow } from '../model';
import { WalletTicket } from '../wallet-ticket';

const row: TicketRow = {
  id: 'r9', numero: 'RES-2026-00009', displayStatus: 'annulee', customerName: 'Sara Benali', customerPhone: '+212600000000', vehicleId: 'v1', photoPath: null,
  vehicleLabel: 'DACIA LOGAN', plate: '8921 | ب | 14', start: '2026-12-20T09:00:00', end: '2026-12-24T18:00:00', departedAt: null, returnedAt: null, days: 4,
  contractStatus: null, depositStatus: null, caution: null, retained: null, amountsVisible: false, paymentStatus: null, balanceDue: null, advance: null, closureReason: null, retentionProposed: null,
  cancelledAt: '2026-12-11T10:00:00', cancelReason: 'Erreur de saisie', cancelledBy: 'Karim',
};

describe('billet d\'une location annulée', () => {
  it('fermé : statut ANNULÉE, date et motif d\'annulation à droite', async () => {
    await render(<WalletTicket row={row} nowMs={Date.parse('2026-12-12T12:00:00')} index={0} open={false} onToggle={() => undefined} canAddPhoto={false} />);
    expect(screen.getByText('ANNULÉE')).toBeTruthy();
    expect(screen.getByText('Erreur de saisie')).toBeTruthy();
    expect(screen.getByText(/11/)).toBeTruthy();
    expect(screen.queryByText('Motif : Erreur de saisie')).toBeNull();
  });

  it('ouvert : motif, qui a annulé et quand, et un seul bouton « Voir le dossier » (ni appel ni WhatsApp)', async () => {
    await render(<WalletTicket row={row} nowMs={Date.parse('2026-12-12T12:00:00')} index={0} open onToggle={() => undefined} canAddPhoto={false} />);
    expect(screen.getByText('Motif : Erreur de saisie')).toBeTruthy();
    expect(screen.getByText(/Annulée par Karim le/)).toBeTruthy();
    expect(screen.getByText('Voir le dossier')).toBeTruthy();
    expect(screen.queryByLabelText('Appeler le client')).toBeNull();
    expect(screen.queryByLabelText('WhatsApp')).toBeNull();
    await fireEvent.press(screen.getByText('Voir le dossier'));
  });

  it('sans motif (annulation ordinaire) : « Motif non renseigné », sans inventer de nom', async () => {
    await render(<WalletTicket row={{ ...row, cancelReason: null, cancelledBy: null }} nowMs={Date.parse('2026-12-12T12:00:00')} index={0} open onToggle={() => undefined} canAddPhoto={false} />);
    expect(screen.getByText('Motif non renseigné')).toBeTruthy();
    expect(screen.getByText(/^Annulée le /)).toBeTruthy();
    expect(screen.queryByText(/Annulée par/)).toBeNull();
  });

  it('ouvert : un appui n\'importe où sur la carte (zone des dates, en-tête) ouvre la page suivante, sans refermer', async () => {
    const toggle = jest.fn();
    mockPush.mockClear();
    await render(<WalletTicket row={row} nowMs={Date.parse('2026-12-12T12:00:00')} index={0} open onToggle={toggle} canAddPhoto={false} />);
    await fireEvent.press(screen.getByText('Motif : Erreur de saisie'));
    expect(mockPush).toHaveBeenCalledTimes(1);
    await fireEvent.press(screen.getByText('Sara Benali'));
    expect(mockPush).toHaveBeenCalledTimes(2);
    expect(toggle).not.toHaveBeenCalled();
  });

  it('fermé : un appui ouvre la carte (rien ne navigue)', async () => {
    const toggle = jest.fn();
    mockPush.mockClear();
    await render(<WalletTicket row={row} nowMs={Date.parse('2026-12-12T12:00:00')} index={0} open={false} onToggle={toggle} canAddPhoto={false} />);
    await fireEvent.press(screen.getByText('Sara Benali'));
    expect(toggle).toHaveBeenCalledTimes(1);
    expect(mockPush).not.toHaveBeenCalled();
  });

  it('ouvert : la flèche referme la carte sans naviguer', async () => {
    const toggle = jest.fn();
    mockPush.mockClear();
    await render(<WalletTicket row={row} nowMs={Date.parse('2026-12-12T12:00:00')} index={0} open onToggle={toggle} canAddPhoto={false} />);
    await fireEvent.press(screen.getByLabelText('Refermer la carte'));
    expect(toggle).toHaveBeenCalledTimes(1);
    expect(mockPush).not.toHaveBeenCalled();
  });
});
