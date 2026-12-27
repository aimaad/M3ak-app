/* eslint-disable import/first -- les « jest.mock » doivent précéder les imports */
import { fireEvent, render, screen } from '@testing-library/react-native';
import React from 'react';

import fr from '@/i18n/locales/fr.json';

const mockLookup = (dict: unknown, key: string): string => key.split('.').reduce<unknown>((node, part) => (node as Record<string, unknown> | undefined)?.[part], dict) as string;
const mockTranslate = (key: string, options?: Record<string, unknown>) => (mockLookup(fr, key) ?? key).replace(/\{\{(\w+)\}\}/g, (_, name) => String(options?.[name] ?? ''));
const mockPages: number[] = [];

jest.mock('@react-native-async-storage/async-storage', () => ({ getItem: jest.fn(), setItem: jest.fn() }));
jest.mock('expo-router', () => ({ router: { push: jest.fn(), back: jest.fn(), replace: jest.fn(), canGoBack: () => true }, Redirect: () => null }));
jest.mock('expo-sharing', () => ({}));
jest.mock('react-native-safe-area-context', () => ({ SafeAreaView: ({ children }: { children: React.ReactNode }) => children, useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }));
jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));
jest.mock('@/i18n/use-language', () => ({ useLanguage: () => ({ language: 'fr', t: mockTranslate }) }));
jest.mock('@/features/storage/hooks', () => ({ useSignedUrl: () => ({ data: undefined }) }));
jest.mock('@/features/agency/hooks', () => ({
  useMyAgency: () => ({ isLoading: false, data: { agencyId: 'a1', role: 'owner', agencyName: 'Agence', memberName: 'Moi' } }),
  useAgencyMembers: () => ({ data: [{ userId: 'u1', nomComplet: 'Sara Alami', role: 'owner' }, { userId: 'u2', nomComplet: null, role: 'employee' }, { userId: 'u3', nomComplet: '', role: 'employee' }] }),
}));
jest.mock('@/features/audit/hooks', () => ({
  AUDIT_PAGE_SIZE: 20,
  toAuditQuery: jest.fn(),
  useAuditPage: (_agency: string, _filters: unknown, page: number) => {
    mockPages.push(page);
    return { isLoading: false, isError: false, data: { entries: [], total: 45 } };
  },
  // Deux lignes sans identifiant de personne : les clés de liste ne doivent pas se répéter.
  useActivitySummary: () => ({ isLoading: false, data: [{ actorId: null, actorName: '', actorRole: null, total: 3, lastAt: null }, { actorId: null, actorName: '', actorRole: null, total: 5, lastAt: null }] }),
}));

import JournalScreen from '../index';

describe('page Traçabilité', () => {
  it('affiche deux lignes anonymes sans avertissement de clé, et pagine l’historique', async () => {
    const errors = jest.spyOn(console, 'error').mockImplementation(() => undefined);
    await render(<JournalScreen />);
    expect(screen.getAllByText('Le système')).toHaveLength(2);
    expect(errors.mock.calls.filter((call) => String(call[0]).includes('key'))).toEqual([]);
    expect(screen.getByText('Page 1 sur 3')).toBeTruthy();
    await fireEvent.press(screen.getAllByLabelText('Suivant')[1]);
    expect(screen.getByText('Page 2 sur 3')).toBeTruthy();
    expect(mockPages).toContain(1);
    errors.mockRestore();
  });

  it('le filtre employé ne montre jamais deux entrées identiques : un membre sans nom est désigné par son rôle, numéroté', async () => {
    await render(<JournalScreen />);
    await fireEvent.press(screen.getByLabelText('Employé : Tous les employés'));
    expect(screen.getByText('Sara Alami')).toBeTruthy();
    expect(screen.getByText('Employé (1)')).toBeTruthy();
    expect(screen.getByText('Employé (2)')).toBeTruthy();
  });
});
