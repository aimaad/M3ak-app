import { tabBarPath } from '../tab-bar-shape';

describe('forme de la barre du bas', () => {
  it('encoche : demi-largeur = racine(rayon² − centre²)', () => {
    const { notchHalfWidth, path } = tabBarPath(360, 68, 33, 11);
    expect(notchHalfWidth).toBeCloseTo(Math.sqrt(33 * 33 - 11 * 11), 5);
    expect(path).toContain('A 33 33 0 1 0'); // grand arc, sens inverse : creux vers le bas
    expect(path.startsWith('M 0 34')).toBe(true);
    expect(path.endsWith('Z')).toBe(true);
  });
  it('sans encoche valable : simple pilule', () => {
    expect(tabBarPath(360, 68, 0, 11).path).not.toContain('A 0 0');
    expect(tabBarPath(360, 68, 0, 11).notchHalfWidth).toBe(0);
    expect(tabBarPath(360, 68, 10, 20).notchHalfWidth).toBe(0); // centre plus bas que le rayon : pas d'intersection
  });
  it('barre trop étroite pour l\'encoche : pas d\'encoche', () => {
    expect(tabBarPath(100, 68, 33, 11).notchHalfWidth).toBe(0);
  });
});
