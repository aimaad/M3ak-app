import { clearOtherVehicle, wantOtherVehicle, wantsOtherVehicle } from '../follow-up';

describe('suite du retour : autre voiture', () => {
  it('se souvient pour la location choisie seulement, puis s\'efface', () => {
    expect(wantsOtherVehicle('r1')).toBe(false);
    wantOtherVehicle('r1');
    expect(wantsOtherVehicle('r1')).toBe(true);
    expect(wantsOtherVehicle('r2')).toBe(false);
    clearOtherVehicle('r1');
    expect(wantsOtherVehicle('r1')).toBe(false);
  });
});
