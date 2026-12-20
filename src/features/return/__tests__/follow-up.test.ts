import { clearOtherVehicle, otherVehicleEndDay, wantOtherVehicle, wantsOtherVehicle } from '../follow-up';

describe('suite du retour : autre voiture', () => {
  it('se souvient pour la location choisie seulement, puis s\'efface', () => {
    expect(wantsOtherVehicle('r1')).toBe(false);
    wantOtherVehicle('r1');
    expect(wantsOtherVehicle('r1')).toBe(true);
    expect(wantsOtherVehicle('r2')).toBe(false);
    expect(otherVehicleEndDay('r1')).toBeNull();
    wantOtherVehicle('r3', '2032-01-16');
    expect(otherVehicleEndDay('r3')).toBe('2032-01-16');
    clearOtherVehicle('r3');
    clearOtherVehicle('r1');
    expect(wantsOtherVehicle('r1')).toBe(false);
  });
});
