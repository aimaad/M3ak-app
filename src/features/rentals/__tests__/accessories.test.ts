import { accessoriesTotal, accessoryLineTotal, maxQuantity, withQuantity } from '../accessories-logic';

describe('accessoires loués', () => {
  it('calcule la ligne : quantité × prix par jour × jours', () => {
    expect(accessoryLineTotal(30, 1, 2)).toBe(60);
    expect(accessoryLineTotal(30, 2, 3)).toBe(180);
    expect(accessoryLineTotal(12.5, 3, 1)).toBe(37.5);
  });

  it('additionne uniquement les accessoires choisis', () => {
    const items = [{ key: 'siege_bebe', dailyPrice: 30 }, { key: 'gps', dailyPrice: 40 }, { key: 'rehausseur', dailyPrice: 20 }];
    expect(accessoriesTotal(items, { siege_bebe: 2, gps: 1 }, 2)).toBe(200);
    expect(accessoriesTotal(items, {}, 5)).toBe(0);
  });

  it("l'employé (prix nul) donne un total de 0 sans erreur", () => {
    expect(accessoriesTotal([{ key: 'gps', dailyPrice: null }], { gps: 1 }, 3)).toBe(0);
  });

  it('respecte le stock : jamais au-delà du disponible, 0 retire la ligne', () => {
    expect(maxQuantity(null)).toBe(10);
    expect(maxQuantity(2)).toBe(2);
    expect(maxQuantity(0)).toBe(0);
    expect(withQuantity({}, 'siege_bebe', 5, 2)).toEqual({ siege_bebe: 2 });
    expect(withQuantity({ siege_bebe: 2 }, 'siege_bebe', 0, 2)).toEqual({});
    expect(withQuantity({}, 'gps', 1, 0)).toEqual({});
  });
});
