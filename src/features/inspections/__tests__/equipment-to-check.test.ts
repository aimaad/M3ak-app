import { equipmentToCheck } from '../equipment-to-check';

const list = [{ key: 'cric' }, { key: 'roue_secours' }, { key: 'triangle' }];

describe('équipements à vérifier au retour', () => {
  it('au départ : toute la liste', () => {
    expect(equipmentToCheck(list, 'depart', { cric: 'present' })).toHaveLength(3);
  });
  it('au retour : seulement ce qui a été remis au départ', () => {
    expect(equipmentToCheck(list, 'retour', { cric: 'present', roue_secours: 'missing', triangle: 'present' }).map((i) => i.key)).toEqual(['cric', 'triangle']);
  });
  it('au retour : un équipement non relevé au départ (ajouté depuis) n\'est pas demandé', () => {
    expect(equipmentToCheck(list, 'retour', { cric: 'present' }).map((i) => i.key)).toEqual(['cric']);
  });
  it('au retour : départ sans relevé (null ou vide) → on ne sait pas, toute la liste', () => {
    expect(equipmentToCheck(list, 'retour', null)).toHaveLength(3);
    expect(equipmentToCheck(list, 'retour', undefined)).toHaveLength(3);
    expect(equipmentToCheck(list, 'retour', {})).toHaveLength(3);
  });
});
