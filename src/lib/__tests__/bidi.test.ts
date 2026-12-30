import { isolateNumbers, isolateNumbersIn } from '../bidi';

describe('numéros en arabe', () => {
  it('isole un numéro de téléphone entier', () => {
    expect(isolateNumbers('+212 661 234 567')).toBe('\u2066+212 661 234 567\u2069');
    expect(isolateNumbers('06 61 23 45 67')).toBe('\u206606 61 23 45 67\u2069');
  });
  it('isole les nombres au milieu d’un texte arabe, sans toucher aux lettres', () => {
    expect(isolateNumbers('الهاتف: 0661234567 مطلوب')).toBe('الهاتف: \u20660661234567\u2069 مطلوب');
    expect(isolateNumbers('المجموع 1 200 درهم')).toBe('المجموع \u20661 200\u2069 درهم');
  });
  it('isole une date et ne rajoute rien sans chiffre', () => {
    expect(isolateNumbers('12/05/2026')).toBe('\u206612/05/2026\u2069');
    expect(isolateNumbers('مرحبا')).toBe('مرحبا');
  });
  it('ne double pas l’isolation', () => {
    const once = isolateNumbers('0661234567');
    expect(isolateNumbers(once)).toBe(once);
  });
  it('n’agit qu’en arabe', () => {
    expect(isolateNumbersIn('0661234567', 'fr')).toBe('0661234567');
    expect(isolateNumbersIn('0661234567', 'ar')).toBe('\u20660661234567\u2069');
    expect(isolateNumbersIn(['a 12', 5], 'ar')).toEqual(['a \u206612\u2069', 5]);
  });
});
