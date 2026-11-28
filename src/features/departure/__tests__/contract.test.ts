import { conditionFromDamages, damageTexts, eighthsToPercent, inspectionStateValues, toLegacyAccessories } from '../contract';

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
  it('ignore les statuts invalides et garde « non » pour le tabac', () => {
    const v = inspectionStateValues({ equipment: { cric: 'cassé' }, cleanlinessInterior: 'bizarre', cleanlinessExterior: undefined, smokeOdor: false });
    expect(v).toEqual({ odeur_tabac_depart: 'Non' });
  });
});

describe('équipements gérés par l\'agence dans le contrat', () => {
  it('utilise les noms de la liste de l\'agence, y compris un équipement ajouté par le propriétaire', () => {
    const v = inspectionStateValues({ equipment: { cle_telecommande: 'present', perso_ab12cd34: 'missing' }, labels: { cle_telecommande: 'Double de la clé', perso_ab12cd34: 'Porte-vélo' }, cleanlinessInterior: null, cleanlinessExterior: null, smokeOdor: null });
    expect(v.equipements_depart).toBe('Double de la clé : présent\nPorte-vélo : MANQUANT');
  });
  it('anciens accessoires du contrat : seulement ce qui est présent et connu', () => {
    expect(toLegacyAccessories({ triangle: 'present', gilet: 'present', cric: 'missing', carte_grise: 'present', perso_x: 'present' }).sort()).toEqual(['carte_grise_vehicule', 'triangle_gilet']);
    expect(toLegacyAccessories(null)).toEqual([]);
  });
});
