import { joinPhone, parseCategories, splitPhone, toggleCategory } from '../categories';

describe('catégories de permis en cases à cocher', () => {
  it('on coche et décoche, enregistré comme « B, C »', () => {
    expect(toggleCategory('', 'B')).toBe('B');
    expect(toggleCategory('B', 'C')).toBe('B, C');
    expect(toggleCategory('C, B', 'B')).toBe('C');
    expect(toggleCategory('B', 'A')).toBe('A, B');
  });
  it('une catégorie inconnue déjà saisie est conservée', () => {
    expect(toggleCategory('B, A1', 'C')).toBe('B, C, A1');
    expect(parseCategories('b ; c,d')).toEqual(['B', 'C', 'D']);
  });
});

describe('téléphone avec +212 dans la case', () => {
  it('numéro marocain', () => {
    expect(joinPhone('6 12 34 56 78')).toBe('+212 6 12 34 56 78');
    expect(joinPhone('0612345678')).toBe('+212 612345678');
    expect(joinPhone('')).toBe('');
    expect(splitPhone('+212 6 12 34 56 78')).toEqual({ foreign: false, rest: '6 12 34 56 78' });
  });
  it('numéro étranger gardé tel quel', () => {
    expect(joinPhone('+33 6 12 34 56 78')).toBe('+33 6 12 34 56 78');
    expect(splitPhone('+33 6 12')).toEqual({ foreign: true, rest: '+33 6 12' });
  });
});
