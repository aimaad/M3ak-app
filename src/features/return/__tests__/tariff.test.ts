import { describeBasis } from '../flow';
import { DEFAULT_COEFFICIENTS, cellKey, damagePrice, gapPercent, indexTariff, parseDepartureTariff, roundTo50, serializeDepartureTariff, TARIFF_CELLS, ZONE_GROUPS } from '../tariff';

describe('barème × coefficient, arrondi à 50 MAD', () => {
  it('arrondit au multiple de 50 le plus proche', () => {
    expect(roundTo50(1040)).toBe(1050);
    expect(roundTo50(1020)).toBe(1000);
    expect(roundTo50(325)).toBe(350);
    expect(roundTo50(324)).toBe(300);
    expect(roundTo50(0)).toBe(0);
  });

  it('prix = barème × coefficient de la catégorie', () => {
    expect(damagePrice(800, DEFAULT_COEFFICIENTS.suv)).toBe(1050); // 1 040 → 1 050
    expect(damagePrice(800, DEFAULT_COEFFICIENTS.economique)).toBe(800);
    expect(damagePrice(500, DEFAULT_COEFFICIENTS.berline)).toBe(600);
    expect(damagePrice(300, DEFAULT_COEFFICIENTS.luxe)).toBe(600);
    expect(damagePrice(900, DEFAULT_COEFFICIENTS.minibus)).toBe(1150); // 1 170 → 1 150
  });

  it('coefficients par défaut de la mission', () => {
    expect(DEFAULT_COEFFICIENTS).toEqual({ economique: 1, compacte: 1, berline: 1.2, suv: 1.3, utilitaire: 1.2, minibus: 1.3, luxe: 2 });
  });
});

describe('barème par zone', () => {
  it('10 lignes sur les 7 groupes de zones', () => {
    expect(TARIFF_CELLS).toHaveLength(10);
    expect(new Set(TARIFF_CELLS.map((c) => c.zone))).toEqual(new Set(ZONE_GROUPS));
  });

  it('indexe par zone, famille et gravité', () => {
    const index = indexTariff([{ zone: 'portiere', family: 'rayure', severity: 'grave', amount: 800 }]);
    expect(index[cellKey('portiere', 'rayure', 'grave')].amount).toBe(800);
  });

  it('écart entre le barème et une référence, en %', () => {
    expect(gapPercent(1000, 800)).toBe(25);
    expect(gapPercent(600, 800)).toBe(-25);
    expect(gapPercent(500, 0)).toBeNull();
  });
});

describe('barème signé dans le contrat', () => {
  it('se sérialise puis se relit à l\'identique', () => {
    const value = serializeDepartureTariff({ category: 'suv', coefficient: 1.3, sha256: 'abcdef0123456789', locked: false, rows: [{ zone: 'portiere', family: 'rayure', severity: 'grave', base: 800, amount: 1050 }] });
    expect(parseDepartureTariff(value)).toEqual({ category: 'suv', coefficient: 1.3, hash: 'abcdef012345', rows: [{ zone: 'portiere', family: 'rayure', severity: 'grave', amount: 1050 }] });
  });

  it('une valeur absente ou abîmée donne null (contrats d\'avant)', () => {
    expect(parseDepartureTariff(undefined)).toBeNull();
    expect(parseDepartureTariff('pas du json')).toBeNull();
    expect(parseDepartureTariff('{"r":3}')).toBeNull();
  });
});

describe('base de calcul « tariff » écrite par le serveur', () => {
  it('barème signé : montre le calcul', () => {
    expect(describeBasis('tariff:portiere:rayure:grave:800:1.3:signed')).toEqual({ key: 'retour.basis.tariffSigned', params: { group: 'portiere', family: 'rayure', severity: 'grave', base: 800, coef: 1.3, amount: 1050 } });
  });
  it('barème actuel de l\'agence (contrat sans barème signé)', () => {
    expect(describeBasis('tariff:jante:jante:modere:500:1:agency')?.key).toBe('retour.basis.tariffAgency');
  });
});
