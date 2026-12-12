/* eslint-disable import/first -- les « jest.mock » doivent précéder les imports */
import { fireEvent, render, screen } from '@testing-library/react-native';
import React from 'react';

import fr from '@/i18n/locales/fr.json';

const mockLookup = (dict: unknown, key: string): string => key.split('.').reduce<unknown>((node, part) => (node as Record<string, unknown> | undefined)?.[part], dict) as string;
const mockTranslate = (key: string, options?: Record<string, unknown>) => {
  const plural = options && typeof options.count === 'number' ? mockLookup(fr, `${key}_${options.count === 1 ? 'one' : 'other'}`) : undefined;
  return (plural ?? mockLookup(fr, key) ?? key).replace(/\{\{(\w+)\}\}/g, (_, name) => String(options?.[name] ?? ''));
};
type PageCall = { filter: string; page: number; per?: number; dates?: { dateFrom: string | null; dateTo: string | null } };
const mockState = {
  params: {} as Record<string, string>,
  counts: { toutes: 10, actives: 3, retard: 1, route: 2, aujourdhui: 0, cloturer: 0, venir: 4, termine: 3, annulee: 3 } as Record<string, number>,
  totals: {} as Record<string, number>,
  pageCalls: [] as PageCall[],
  countCalls: [] as ({ dateFrom: string | null; dateTo: string | null } | undefined)[],
};

jest.mock('expo-router', () => ({ router: { push: jest.fn() }, useIsFocused: () => true, useLocalSearchParams: () => mockState.params }));
jest.mock('react-native-safe-area-context', () => ({ SafeAreaView: ({ children }: { children: React.ReactNode }) => children, useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }));
jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));
jest.mock('@tanstack/react-query', () => ({ ...jest.requireActual('@tanstack/react-query'), useQueryClient: () => ({ invalidateQueries: jest.fn() }) }));
jest.mock('@/i18n/use-language', () => ({ useLanguage: () => ({ language: 'fr', t: mockTranslate }) }));
jest.mock('@/features/agency/hooks', () => ({ useMyAgency: () => ({ data: { agencyId: 'a1', role: 'owner' } }) }));
jest.mock('@/hooks/use-tab-bar-inset', () => ({ useTabBarInset: () => 0 }));
jest.mock('@/hooks/use-refresh-on-focus', () => ({ useRefreshOnFocus: () => undefined }));
jest.mock('@/features/rentals/booking/ui', () => ({ SearchBox: () => null }));
jest.mock('../wallet-ticket', () => {
  const { Text } = jest.requireActual('react-native');
  return { WalletTicket: ({ row, open }: { row: { numero: string }; open: boolean }) => <Text>{`${row.numero}${open ? ' (ouvert)' : ''}`}</Text> };
});
jest.mock('../hooks', () => ({
  useNowTicker: () => new Date(2026, 11, 12, 15, 30).getTime(),
  useTicketCounts: (dates?: { dateFrom: string | null; dateTo: string | null }) => {
    mockState.countCalls.push(dates);
    return { data: mockState.counts, isLoading: false, isError: false, refetch: jest.fn() };
  },
  useTicketPage: (filter: string, page: number, _range: unknown, per?: number, _search?: string, dates?: { dateFrom: string | null; dateTo: string | null }) => {
    mockState.pageCalls.push({ filter, page, per, dates });
    const total = mockState.totals[filter] ?? 0;
    const rows = Array.from({ length: Math.min(per ?? 10, Math.max(0, total - (page - 1) * (per ?? 10))) }, (_, i) => ({ id: `${filter}-${page}-${i}`, numero: `${filter.toUpperCase()}-${page}-${i}`, displayStatus: 'annulee' }));
    return { data: { rows, total }, isLoading: false };
  },
}));

import { WalletScreen } from '../wallet-screen';

const last = <T,>(items: T[]) => items[items.length - 1];
const startOfToday = () => { const n = new Date(); return new Date(n.getFullYear(), n.getMonth(), n.getDate()); };

describe('page Locations : filtre de dates, accueil, annulées', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    Object.assign(mockState, { params: {}, totals: { annulee: 3 }, pageCalls: [], countCalls: [] });
  });

  it('par défaut : « Toutes les dates », aucune période envoyée au serveur', async () => {
    await render(<WalletScreen />);
    expect(screen.getByText('Toutes les dates')).toBeTruthy();
    expect(last(mockState.countCalls)).toEqual({ dateFrom: null, dateTo: null });
    expect(screen.queryByLabelText('Retirer le filtre de dates')).toBeNull();
  });

  it('choix rapide « Aujourd\'hui » : la pastille passe à la période (avec une croix) et le serveur reçoit les mêmes bornes pour les tuiles et les piles', async () => {
    await render(<WalletScreen />);
    await fireEvent.press(screen.getByLabelText('Filtre de dates : Toutes les dates'));
    await fireEvent.press(screen.getByText("Aujourd'hui"));
    expect(screen.getByLabelText("Filtre de dates : Aujourd'hui")).toBeTruthy();
    expect(screen.getByLabelText('Retirer le filtre de dates')).toBeTruthy();
    const from = startOfToday();
    const to = new Date(from.getFullYear(), from.getMonth(), from.getDate() + 1);
    expect(last(mockState.countCalls)).toEqual({ dateFrom: from.toISOString(), dateTo: to.toISOString() });
    expect(last(mockState.pageCalls.filter((c) => c.filter === 'traiter'))?.dates).toEqual({ dateFrom: from.toISOString(), dateTo: to.toISOString() });
    await fireEvent.press(screen.getByLabelText('Retirer le filtre de dates'));
    expect(screen.getByText('Toutes les dates')).toBeTruthy();
    expect(last(mockState.countCalls)).toEqual({ dateFrom: null, dateTo: null });
  });

  it('arrivée depuis l\'accueil (« 3 départs · 7 jours ») : tuile À venir ET pastille « 7 derniers jours », mêmes bornes que l\'accueil', async () => {
    mockState.params = { focus: 'departures', period: '7d' };
    await render(<WalletScreen />);
    expect(screen.getByLabelText('Filtre de dates : 7 derniers jours')).toBeTruthy();
    expect(screen.getByLabelText('À venir, 4').props.accessibilityState.selected).toBe(true);
    const now = new Date();
    const to = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
    const from = new Date(to.getFullYear(), to.getMonth(), to.getDate() - 7);
    expect(last(mockState.countCalls)).toEqual({ dateFrom: from.toISOString(), dateTo: to.toISOString() });
    // La pile garde le filtre de l'accueil (même règle serveur) ; le filtre de dates ne s'y ajoute pas une seconde fois.
    const pile = last(mockState.pageCalls);
    expect(pile?.filter).toBe('periode_departs');
    expect(pile?.dates).toBeUndefined();
  });

  it('depuis l\'accueil : toucher une autre tuile garde la période ; retirer la période garde la tuile (séparément)', async () => {
    mockState.params = { focus: 'departures', period: '7d' };
    await render(<WalletScreen />);
    await fireEvent.press(screen.getByLabelText('Sur la route, 2'));
    expect(screen.getByLabelText('Filtre de dates : 7 derniers jours')).toBeTruthy();
    expect(screen.getByLabelText('Sur la route, 2').props.accessibilityState.selected).toBe(true);
    await fireEvent.press(screen.getByLabelText('Retirer le filtre de dates'));
    expect(screen.getByText('Toutes les dates')).toBeTruthy();
    expect(screen.getByLabelText('Sur la route, 2').props.accessibilityState.selected).toBe(true);
  });

  it('anciens liens ?focus=… sans période : « Aujourd\'hui » par défaut', async () => {
    mockState.params = { focus: 'active' };
    await render(<WalletScreen />);
    expect(screen.getByLabelText("Filtre de dates : Aujourd'hui")).toBeTruthy();
  });

  it('ancien lien « en attente de confirmation » : pas de période, tuile À venir', async () => {
    mockState.params = { focus: 'pending' };
    await render(<WalletScreen />);
    expect(screen.getByText('Toutes les dates')).toBeTruthy();
    expect(screen.getByLabelText('À venir, 4').props.accessibilityState.selected).toBe(true);
  });

  it('« Afficher les locations annulées (3) » : le nombre vient du serveur ; un tap affiche la pile ANNULÉES, un second la masque', async () => {
    await render(<WalletScreen />);
    expect(screen.queryByText('ANNULÉES')).toBeNull();
    await fireEvent.press(screen.getByText('Afficher les locations annulées (3)'));
    expect(screen.getByText('ANNULÉES')).toBeTruthy();
    expect(screen.getByText('ANNULEE-1-0')).toBeTruthy();
    expect(screen.getByText('Masquer les locations annulées')).toBeTruthy();
    await fireEvent.press(screen.getByText('Masquer les locations annulées'));
    expect(screen.queryByText('ANNULÉES')).toBeNull();
    expect(screen.getByText('Afficher les locations annulées (3)')).toBeTruthy();
  });

  it('annulées : pagination de 10 côté serveur, et le filtre de dates s\'applique aussi', async () => {
    mockState.totals = { annulee: 25 };
    mockState.counts = { ...mockState.counts, annulee: 25 };
    await render(<WalletScreen />);
    await fireEvent.press(screen.getByLabelText('Filtre de dates : Toutes les dates'));
    await fireEvent.press(screen.getByText('30 derniers jours'));
    await fireEvent.press(screen.getByText('Afficher les locations annulées (25)'));
    const first = last(mockState.pageCalls.filter((c) => c.filter === 'annulee'));
    expect(first).toMatchObject({ page: 1, per: 10 });
    expect(first?.dates?.dateFrom).not.toBeNull();
    await fireEvent.press(screen.getByLabelText('Page suivante'));
    expect(last(mockState.pageCalls.filter((c) => c.filter === 'annulee'))).toMatchObject({ page: 2, per: 10 });
  });

  it('les annulées ne sont dans aucune pile des tuiles : « Toutes » n\'appelle jamais le filtre annulée tant que le bouton n\'est pas touché', async () => {
    await render(<WalletScreen />);
    expect(mockState.pageCalls.some((c) => c.filter === 'annulee')).toBe(false);
  });

  it('aucune annulée : pas de bouton', async () => {
    mockState.counts = { ...mockState.counts, annulee: 0 };
    await render(<WalletScreen />);
    expect(screen.queryByText(/Afficher les locations annulées/)).toBeNull();
  });

  it('lien direct ?tile=venir (notification « contrat à signer ») : la tuile À venir est active', async () => {
    mockState.params = { tile: 'venir' };
    await render(<WalletScreen />);
    expect(screen.getByLabelText('À venir, 4').props.accessibilityState.selected).toBe(true);
  });
});
