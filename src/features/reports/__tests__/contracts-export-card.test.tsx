/* eslint-disable import/first -- les « jest.mock » doivent précéder les imports */
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import React from 'react';
import { Share } from 'react-native';

import fr from '@/i18n/locales/fr.json';

const mockLookup = (dict: unknown, key: string): string => key.split('.').reduce<unknown>((node, part) => (node as Record<string, unknown> | undefined)?.[part], dict) as string;
const mockTranslate = (key: string, options?: Record<string, unknown>) => (mockLookup(fr, key) ?? key).replace(/\{\{(\w+)\}\}/g, (_, name) => String(options?.[name] ?? ''));
const mockState = { canSee: true, request: jest.fn() };

jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }));
jest.mock('@/i18n/use-language', () => ({ useLanguage: () => ({ language: 'fr', t: mockTranslate }) }));
jest.mock('@/features/agency/hooks', () => ({ useMyAgency: () => ({ data: { agencyId: 'a1', role: 'owner' } }) }));
jest.mock('@/features/agency/amount-rights', () => ({ useAmountRights: () => ({ canSee: mockState.canSee, canEdit: false, ready: true }) }));
jest.mock('../export-api', () => ({
  ExportError: class extends Error { code: string; constructor(code: string) { super(code); this.code = code; } },
  requestContractsExport: (...args: unknown[]) => mockState.request(...args),
}));

import { ExportError } from '../export-api';
import { ContractsExportCard } from '../contracts-export-card';
import { exceedsMaxRange, exportErrorKey, selectedKinds, DEFAULT_KINDS } from '../export-model';

describe('règles de l\'export', () => {
  it('3 mois au plus (même règle que le serveur)', () => {
    expect(exceedsMaxRange({ from: new Date(2026, 0, 1), to: new Date(2026, 3, 1) })).toBe(false);
    expect(exceedsMaxRange({ from: new Date(2026, 0, 1), to: new Date(2026, 3, 2) })).toBe(true);
    expect(exceedsMaxRange({ from: new Date(2026, 11, 1), to: new Date(2027, 2, 1) })).toBe(false);
  });
  it('contrats cochés par défaut ; messages d\'erreur connus', () => {
    expect(selectedKinds(DEFAULT_KINDS)).toEqual(['contracts']);
    expect(exportErrorKey('export_forbidden')).toBe('rapports.export.errors.export_forbidden');
    expect(exportErrorKey('quelque_chose')).toBe('rapports.export.errors.unknown');
  });
});

const box = (name: string) => screen.getByRole('checkbox', { name });

describe('carte « Exporter les contrats »', () => {
  beforeEach(() => { jest.clearAllMocks(); mockState.canSee = true; mockState.request = jest.fn(); });

  it('absente pour qui ne voit pas les montants', async () => {
    mockState.canSee = false;
    await render(<ContractsExportCard />);
    expect(screen.queryByLabelText('Exporter les contrats')).toBeNull();
  });

  it('par défaut : contrats cochés, avenants et reçus non cochés', async () => {
    await render(<ContractsExportCard />);
    expect(screen.getByLabelText('Exporter les contrats')).toBeTruthy();
    expect(box('Contrats signés').props.accessibilityState.checked).toBe(true);
    expect(box('Avenants').props.accessibilityState.checked).toBe(false);
    expect(box('Reçus de paiement et de caution').props.accessibilityState.checked).toBe(false);
  });

  it('« Préparer l\'export » : envoie la période et les genres cochés, puis propose le partage du lien', async () => {
    mockState.request.mockResolvedValue({ url: 'https://exemple.test/zip', fileName: 'contrats_2026-12-01_2026-12-31.zip', files: 7, listed: 8, missing: 1, bytes: 1000, expiresAt: '' });
    const share = jest.spyOn(Share, 'share').mockResolvedValue({ action: 'sharedAction' } as never);
    await render(<ContractsExportCard />);
    await fireEvent.press(box('Avenants'));
    await fireEvent.press(screen.getByText("Préparer l'export"));
    await waitFor(() => expect(screen.getByText('Export prêt : 7 fichier(s)')).toBeTruthy());
    const call = mockState.request.mock.calls[0][0];
    expect(call.agencyId).toBe('a1');
    expect(call.kinds).toEqual(['contracts', 'avenants']);
    expect(call.to.getTime()).toBeGreaterThan(call.from.getTime());
    expect(screen.getByText('1 PDF manquant(s) : ils sont signalés dans le sommaire.')).toBeTruthy();
    expect(screen.getByText('Le lien de téléchargement est valable 1 heure.')).toBeTruthy();
    await fireEvent.press(screen.getByText('Partager le fichier'));
    expect(share).toHaveBeenCalledWith({ message: 'contrats_2026-12-01_2026-12-31.zip\nhttps://exemple.test/zip' });
  });

  it('aucun genre coché : bouton désactivé, rien n\'est demandé', async () => {
    await render(<ContractsExportCard />);
    await fireEvent.press(box('Contrats signés'));
    expect(screen.getByRole('button', { name: "Préparer l'export" }).props.accessibilityState.disabled).toBe(true);
    await fireEvent.press(screen.getByText("Préparer l'export"));
    expect(mockState.request).not.toHaveBeenCalled();
  });

  it('refus du serveur : le message exact (réservé au propriétaire…)', async () => {
    mockState.request.mockRejectedValue(new ExportError('export_forbidden'));
    await render(<ContractsExportCard />);
    await fireEvent.press(screen.getByText("Préparer l'export"));
    await waitFor(() => expect(screen.getByText('Cet export est réservé au propriétaire et aux personnes qui voient les montants.')).toBeTruthy());
  });

  it('rien sur la période : message clair', async () => {
    mockState.request.mockRejectedValue(new ExportError('nothing_to_export'));
    await render(<ContractsExportCard />);
    await fireEvent.press(screen.getByText("Préparer l'export"));
    await waitFor(() => expect(screen.getByText('Aucun document sur cette période.')).toBeTruthy());
  });
});
