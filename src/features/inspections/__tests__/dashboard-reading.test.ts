import { dirtiestCleanliness, latestDashboardReading, majorityCleanliness, suggestCleanliness } from '../dashboard-reading';
import type { PhotoV2 } from '../photo-progress';

const ph = (over: Partial<PhotoV2>): PhotoV2 => ({ id: 'x', angle: 'avant', kind: 'face', seq: 1, validation: 'valide', detectedFace: null, rejectReason: null, ...over });

describe('lecture du tableau de bord', () => {
  it('dernière photo de tableau de bord non refusée qui a donné une valeur', () => {
    const photos = [ph({ angle: 'tableau_de_bord', kind: 'interior', seq: 1, readOdometer: 100, readFuel: 2 }), ph({ angle: 'tableau_de_bord', kind: 'interior', seq: 2, readOdometer: 120, readFuel: null }), ph({ angle: 'tableau_de_bord', kind: 'interior', seq: 3, validation: 'refusee', readOdometer: 999 })];
    expect(latestDashboardReading(photos)).toEqual({ km: 120, fuel: null });
  });
  it('rien lu, ou autres photos : null', () => {
    expect(latestDashboardReading([ph({ angle: 'tableau_de_bord', kind: 'interior' })])).toBeNull();
    expect(latestDashboardReading([ph({ readOdometer: 5 })])).toBeNull();
    expect(latestDashboardReading([])).toBeNull();
  });
});

describe('propreté suggérée', () => {
  it('niveau le plus fréquent ; à égalité le plus sale ; aucun avis : null', () => {
    expect(majorityCleanliness(['propre', 'propre', 'sale'])).toBe('propre');
    expect(majorityCleanliness(['propre', 'sale'])).toBe('sale');
    expect(majorityCleanliness(['sale', 'tres_sale'])).toBe('tres_sale');
    expect(majorityCleanliness([null, undefined])).toBeNull();
    expect(majorityCleanliness([])).toBeNull();
  });
  it('extérieur = faces du tour (ni roues, ni refusées) ; intérieur = photos de l\'intérieur', () => {
    const s = suggestCleanliness([
      ph({ angle: 'avant', readCleanliness: 'sale' }), ph({ angle: 'arriere', readCleanliness: 'sale' }), ph({ angle: 'jante_avant_droit', readCleanliness: 'tres_sale' }), ph({ angle: 'avant_droit', validation: 'refusee', readCleanliness: 'tres_sale' }),
      ph({ angle: 'coffre_interieur', kind: 'interior', readCleanliness: 'propre' }),
    ]);
    expect(s).toEqual({ exterior: 'sale', interior: 'propre' });
  });
  it('intérieur : une seule photo sale suffit (coussin taché), la majorité propre ne la masque pas', () => {
    const s = suggestCleanliness([
      ph({ angle: 'tableau_de_bord', kind: 'interior', readCleanliness: 'propre' }), ph({ angle: 'sieges_avant', kind: 'interior', readCleanliness: 'propre' }),
      ph({ angle: 'sieges_arriere', kind: 'interior', readCleanliness: 'sale' }), ph({ angle: 'coffre_interieur', kind: 'interior', readCleanliness: 'propre' }),
    ]);
    expect(s.interior).toBe('sale');
    expect(dirtiestCleanliness(['propre', 'tres_sale', 'sale'])).toBe('tres_sale');
    expect(dirtiestCleanliness([null, undefined])).toBeNull();
  });
});
