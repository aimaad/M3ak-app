/* eslint-disable import/first -- les « jest.mock » doivent précéder les imports */
import { fireEvent, render, screen } from '@testing-library/react-native';
import React from 'react';

import fr from '@/i18n/locales/fr.json';

const mockLookup = (dict: unknown, key: string): string => key.split('.').reduce<unknown>((node, part) => (node as Record<string, unknown> | undefined)?.[part], dict) as string;
const mockTranslate = (key: string, options?: Record<string, unknown>) => (mockLookup(fr, key) ?? key).replace(/\{\{(\w+)\}\}/g, (_, name) => String(options?.[name] ?? ''));

jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));
jest.mock('@/i18n/use-language', () => ({ useLanguage: () => ({ language: 'fr', t: mockTranslate }) }));
jest.mock('@react-native-async-storage/async-storage', () => ({ getItem: jest.fn(), setItem: jest.fn() }));
jest.mock('@/lib/supabase', () => ({ getSupabase: () => ({}) }));
jest.mock('react-native-reanimated', () => { const { View } = jest.requireActual('react-native'); const chain: any = { duration: () => chain, easing: () => chain }; return { __esModule: true, default: { View }, Easing: { bezier: () => ({}) }, FadeIn: chain, LinearTransition: chain, useReducedMotion: () => true }; });

const mockRefund = jest.fn().mockResolvedValue(undefined);
const mockClose = jest.fn().mockResolvedValue(undefined);
let mockState: Record<string, unknown> | undefined;
jest.mock('../hooks', () => ({
  useClosureState: () => ({ data: mockState }),
  useConfirmRefund: () => ({ mutateAsync: (m: string) => mockRefund(m), isPending: false }),
  useConfirmDue: () => ({ mutateAsync: jest.fn(), isPending: false }),
  useCloseFile: () => ({ mutateAsync: () => mockClose(), isPending: false }),
}));

import { ClosurePanel } from '../closure-panel';

const base = { rentalStatus: 'terminee', canAct: true, hasSettlement: true, settlementValidated: true, refundNeeded: true, refundedAt: null, refundMethod: null, refundedBy: null, dueNeeded: false, dueCollectedAt: null, dueMethod: null, balanceOk: true, closedAt: null, closedBy: null, toReturn: 1500, dueAmount: null, balance: null };

describe('panneau de clôture définitive', () => {
  beforeEach(() => { mockRefund.mockClear(); mockClose.mockClear(); });

  it('caution à rendre : il faut choisir le mode, puis confirmer ; « Confirmer la clôture » reste désactivé', async () => {
    mockState = { ...base };
    await render(<ClosurePanel rentalId="r1" />);
    expect(screen.getByText(/Rendre la caution au client/)).toBeTruthy();
    await fireEvent.press(screen.getByText('Virement'));
    await fireEvent.press(screen.getByText('La caution a été rendue'));
    expect(mockRefund).toHaveBeenCalledWith('virement');
    await fireEvent.press(screen.getByText('Confirmer la clôture'));
    expect(mockClose).not.toHaveBeenCalled();
  });

  it('tout est réglé : un clic sur « Confirmer la clôture » clôture le dossier', async () => {
    mockState = { ...base, refundedAt: '2027-03-10T10:00:00Z', refundMethod: 'especes', refundedBy: 'Sara' };
    const onDone = jest.fn();
    await render(<ClosurePanel rentalId="r1" onDone={onDone} />);
    await fireEvent.press(screen.getByText('Confirmer la clôture'));
    expect(mockClose).toHaveBeenCalledTimes(1);
  });

  it('dossier déjà clôturé : message, plus aucun bouton', async () => {
    mockState = { ...base, refundedAt: '2027-03-10T10:00:00Z', closedAt: '2027-03-11T10:00:00Z', closedBy: 'Sara' };
    await render(<ClosurePanel rentalId="r1" />);
    expect(screen.getByText('DOSSIER CLÔTURÉ')).toBeTruthy();
    expect(screen.queryByText('Confirmer la clôture')).toBeNull();
  });
});
