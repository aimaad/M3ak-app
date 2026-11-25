import { COMPRESSION, evidencePath, toHex } from '../evidence';

jest.mock('expo-crypto', () => ({}));
jest.mock('expo-file-system', () => ({ File: class {} }));
jest.mock('expo-image-manipulator', () => ({}));
jest.mock('@/lib/supabase', () => ({ getSupabase: jest.fn() }));


describe('preuves photo', () => {
  it('nomme le fichier d\'après son empreinte, dans le dossier agence/inspection', () => {
    expect(evidencePath('a1', 'i1', 'ab'.repeat(32))).toBe(`a1/i1/${'ab'.repeat(32)}.jpg`);
  });
  it('convertit un résumé SHA-256 en hexadécimal sur 64 caractères', () => {
    const buf = new Uint8Array(32).fill(15).buffer;
    expect(toHex(buf)).toBe('0f'.repeat(32));
  });
  it('compresse à 2048 px (faces, intérieur) et 3000 px (gros plans), qualité 0,78', () => {
    expect(COMPRESSION.face).toEqual({ width: 2048, quality: 0.78 });
    expect(COMPRESSION.interior.width).toBe(2048);
    expect(COMPRESSION.closeup).toEqual({ width: 3000, quality: 0.78 });
  });
});
