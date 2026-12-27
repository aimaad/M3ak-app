/* eslint-disable import/first -- les « jest.mock » doivent précéder les imports */
jest.mock('@react-native-async-storage/async-storage', () => ({ getItem: jest.fn(), setItem: jest.fn() }));

import { cacheFileName } from '../cached-image';

describe('cache disque des images', () => {
  it('nom de fichier sûr, avec l’extension quand elle est connue', () => {
    expect(cacheFileName('agency-assets', 'abc/logo-1700.png')).toBe('agency-assets__abc_logo-1700.png');
    expect(cacheFileName('vehicle-photos', 'a/b/photo-1.JPG')).toBe('vehicle-photos__a_b_photo-1.JPG');
    expect(cacheFileName('x', 'a b/é?.bin')).toMatch(/^[a-zA-Z0-9._-]+\.img$/);
  });
  it('deux fichiers différents ne partagent jamais le même nom', () => {
    expect(cacheFileName('b', 'a/x.png')).not.toBe(cacheFileName('b', 'a/y.png'));
    expect(cacheFileName('b1', 'a/x.png')).not.toBe(cacheFileName('b2', 'a/x.png'));
  });
});
