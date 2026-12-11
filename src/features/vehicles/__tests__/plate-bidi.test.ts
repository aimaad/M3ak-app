import { isolatePlate } from '../plate-bidi';

describe('plaque dans une phrase ou un document', () => {
  it('garde « numéro | lettre | région » et l\'entoure d\'isolats gauche → droite', () => {
    const out = isolatePlate('8921 | ب | 14');
    expect(out).toBe('⁦8921 | ب | 14⁩');
  });
  it('remet dans le bon ordre une plaque écrite avec des tirets', () => {
    expect(isolatePlate('8921-ب-14')).toBe('⁦8921 | ب | 14⁩');
  });
  it('plaque sans lettre arabe : texte simple isolé, un seul bloc', () => {
    expect(isolatePlate('A12345')).toBe('⁦A12345⁩');
  });
  it('vide reste vide', () => {
    expect(isolatePlate('')).toBe('');
    expect(isolatePlate(null)).toBe('');
  });
});
