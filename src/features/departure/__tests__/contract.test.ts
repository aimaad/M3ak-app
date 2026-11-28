import { conditionFromDamages, damageTexts, eighthsToPercent, inspectionStateValues } from '../contract';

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

describe('constats de l\'inspection dans le contrat', () => {
  it('liste les équipements présents et manquants, la propreté et l\'odeur de tabac', () => {
    const v = inspectionStateValues({ equipment: { roue_secours: 'present', cric: 'missing', extincteur: 'present' }, cleanlinessInterior: 'sale', cleanlinessExterior: 'propre', smokeOdor: true });
    expect(v.equipements_depart).toBe('Roue de secours : présent\nCric : MANQUANT\nExtincteur : présent');
    expect(v.proprete_depart).toBe('Intérieur sale · Extérieur propre');
    expect(v.odeur_tabac_depart).toBe('Oui');
  });
  it('n\'écrit rien quand rien n\'a été constaté (inspection passée)', () => {
    expect(inspectionStateValues({ equipment: null, cleanlinessInterior: null, cleanlinessExterior: null, smokeOdor: null })).toEqual({});
  });
  it('ignore les valeurs inconnues et garde « non » pour le tabac', () => {
    const v = inspectionStateValues({ equipment: { cric: 'cassé', inconnu: 'present' }, cleanlinessInterior: 'bizarre', cleanlinessExterior: undefined, smokeOdor: false });
    expect(v).toEqual({ odeur_tabac_depart: 'Non' });
  });
});
