import { pathUnder } from '../../../../supabase/functions/_shared/storage-paths';

const A = 'aaaaaaaa-0000-0000-0000-000000000001';
const B = 'bbbbbbbb-0000-0000-0000-000000000002';
const C = 'cc000000-0000-0000-0000-000000000001';

describe('chemins lus par le serveur', () => {
  it('accepte un fichier du dossier de l\'agence, ou de l\'entité', () => {
    expect(pathUnder(`${A}/12000000/abc.jpg`, A)).toBe(true);
    expect(pathUnder(`${A}/${C}/contrat-1.pdf`, A, C)).toBe(true);
  });

  it('refuse le dossier d\'une autre agence, d\'une autre entité, ou le dossier lui-même', () => {
    expect(pathUnder(`${B}/x/abc.jpg`, A)).toBe(false);
    expect(pathUnder(`${A}/autre/x.pdf`, A, C)).toBe(false);
    expect(pathUnder(`${A}/`, A)).toBe(false);
    expect(pathUnder(A, A)).toBe(false);
  });

  it('refuse « .. », les doubles barres, les valeurs absentes et les dossiers piégés', () => {
    expect(pathUnder(`${A}/../${B}/x.jpg`, A)).toBe(false);
    expect(pathUnder(`${A}//x.jpg`, A)).toBe(false);
    expect(pathUnder(null, A)).toBe(false);
    expect(pathUnder(`${A}/x.jpg`, '')).toBe(false);
    expect(pathUnder(`${A}/x.jpg`, `${A}/x`)).toBe(false);
    expect(pathUnder(`${A}x/y.jpg`, A)).toBe(false);
  });
});
