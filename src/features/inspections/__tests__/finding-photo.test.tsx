/* eslint-disable import/first -- les « jest.mock » doivent précéder les imports et utilisent require */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react-native';
import React from 'react';

const mockLoad = jest.fn();
jest.mock('@/i18n/use-language', () => ({ useLanguage: () => ({ language: 'fr', t: (key: string) => key }) }));
jest.mock('../v2-api', () => ({ loadFindingPhoto: (...a: unknown[]) => mockLoad(...a) }));

import { boxStyle, parseBox } from '../finding-box';
import { FindingPhoto } from '../finding-photo';

const wrap = (ui: React.ReactElement) => <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } })}>{ui}</QueryClientProvider>;

describe('photo d\'un dommage proposé par l\'IA', () => {
  beforeEach(() => mockLoad.mockReset());

  it('dessine le cadre du dommage au bon endroit', async () => {
    mockLoad.mockResolvedValue({ url: 'https://x/p.jpg', width: 4000, height: 3000 });
    await render(wrap(<FindingPhoto photoId="p1" bbox={{ x: 0.2, y: 0.3, w: 0.4, h: 0.1 }} />));
    const box = await screen.findByTestId('finding-box');
    expect(box.props.style).toMatchObject({ left: '20%', top: '30%', width: '40%', height: '10%' });
  });
  it('sans cadre connu : la photo seule, sans erreur', async () => {
    mockLoad.mockResolvedValue({ url: 'https://x/p.jpg', width: 4, height: 3 });
    await render(wrap(<FindingPhoto photoId="p1" bbox={null} />));
    expect(await screen.findByLabelText('inspectionMap.photoLabel')).toBeTruthy();
    expect(screen.queryByTestId('finding-box')).toBeNull();
  });
  it('photo introuvable (hors ligne) : rien n\'est affiché, l\'écran reste utilisable', async () => {
    mockLoad.mockResolvedValue(null);
    await render(wrap(<FindingPhoto photoId="p1" bbox={{ x: 0, y: 0, w: 1, h: 1 }} />));
    await new Promise((r) => setTimeout(r, 20));
    expect(screen.queryByTestId('finding-box')).toBeNull();
  });
  it('pourcentages du cadre', () => {
    expect(boxStyle({ x: 0.5, y: 0.25, w: 0.1, h: 0.2 })).toEqual({ left: '50%', top: '25%', width: '10%', height: '20%' });
  });
  it('lecture sûre du cadre venu de la base', () => {
    expect(parseBox({ x: 0.1, y: 0.2, w: 0.3, h: 0.4 })).toEqual({ x: 0.1, y: 0.2, w: 0.3, h: 0.4 });
    expect(parseBox({ x: -1, y: 2, w: 0.3, h: 0.4 })).toEqual({ x: 0, y: 1, w: 0.3, h: 0.4 });
    expect(parseBox(null)).toBeNull();
    expect(parseBox({ x: 'a', y: 0, w: 1, h: 1 })).toBeNull();
    expect(parseBox({ x: 0, y: 0, w: 0, h: 1 })).toBeNull();
  });
});
