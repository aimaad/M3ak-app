import { conditionFromDamages, damageTexts, eighthsToPercent } from '../contract';

describe('contrat de départ automatique', () => {
  it('convertit le carburant en huitièmes en pourcentage', () => {
    expect(eighthsToPercent(8)).toBe(100);
    expect(eighthsToPercent(6)).toBe(75);
    expect(eighthsToPercent(4)).toBe(50);
    expect(eighthsToPercent(0)).toBe(0);
    expect(eighthsToPercent(null)).toBeNull();
    expect(eighthsToPercent(undefined)).toBeNull();
  });

  it('déduit l\'état général de la carte des dommages', () => {
    expect(conditionFromDamages([])).toBe('bon');
    expect(conditionFromDamages([{ gravite: 'leger' }])).toBe('moyen');
    expect(conditionFromDamages([{ gravite: 'leger' }, { gravite: 'modere' }])).toBe('moyen');
    expect(conditionFromDamages([{ gravite: 'grave' }])).toBe('mauvais');
    expect(conditionFromDamages([{ gravite: 'leger' }, { gravite: 'leger' }, { gravite: 'leger' }, { gravite: 'leger' }])).toBe('mauvais');
  });

  it('écrit les dommages dans un ordre stable', () => {
    const label = (z: string, t: string) => `${z}/${t}`;
    expect(damageTexts([{ zone: 'toit', type: 'bosse', gravite: 'leger' }, { zone: 'capot', type: 'rayure', gravite: 'leger' }], label)).toEqual(['capot/rayure', 'toit/bosse']);
  });
});
