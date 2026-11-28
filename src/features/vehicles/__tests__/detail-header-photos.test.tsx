/* eslint-disable import/first -- les « jest.mock » doivent précéder les imports */
import { fireEvent, render, screen } from '@testing-library/react-native';

jest.mock('@/i18n/use-language', () => {
  const dict = require('../../../i18n/locales/fr.json');
  const get = (key: string) => key.split('.').reduce((node: unknown, part) => (node as Record<string, unknown> | undefined)?.[part], dict) as string | undefined;
  return { useLanguage: () => ({ language: 'fr', t: (key: string, vars?: Record<string, unknown>) => (get(key) ?? key).replace(/\{\{(\w+)\}\}/g, (_m: string, n: string) => String(vars?.[n] ?? '')) }) };
});
jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 47, bottom: 34, left: 0, right: 0 }) }));
jest.mock('../detail/photo-pager', () => ({ PhotoPager: () => null }));
jest.mock('../add/plate-display', () => ({ PlateDisplay: () => null }));

import type { Vehicle } from '../types';
import { DetailHeader } from '../detail/detail-header';

describe('fiche véhicule : bouton des photos', () => {
  it('« Gérer les photos » appelle l’ouverture de l’écran Photos', async () => {
    const onPhotos = jest.fn();
    const vehicle = { id: 'v1', marque: 'Dacia', modele: 'Sandero', immatriculation: '5002-B-14', carburant: 'diesel', kilometrage: 1000, photos: [], categorie: 'economique' } as unknown as Vehicle;
    await render(<DetailHeader vehicle={vehicle} badge={null} photoCount={0} onBack={jest.fn()} onShare={jest.fn()} onMore={jest.fn()} onPhotos={onPhotos} />);
    await fireEvent.press(screen.getByText('Gérer les photos'));
    expect(onPhotos).toHaveBeenCalledTimes(1);
  });
});
