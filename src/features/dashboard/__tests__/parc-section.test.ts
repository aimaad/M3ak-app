import { parcCells } from '../parc-section';

describe('parc : une case par voiture', () => {
  it('ordre : en location, à inspecter, disponibles', () => {
    const cells = parcCells({ free: 2, rented: 1, toInspect: 1, total: 4 });
    expect(cells.map((c) => c.status)).toEqual(['rented', 'toInspect', 'free', 'free']);
  });
  it('plafonne la grille', () => {
    expect(parcCells({ free: 100, rented: 0, toInspect: 0, total: 100 })).toHaveLength(40);
  });
});
