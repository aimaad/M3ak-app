import { effectiveInteriorAngle, INTERIOR_ANGLES, latestRecognizedInterior } from '../interior-view';
import { computeStationCoverage } from '../live-capture/stations';
import { inspectionIssues } from '../photo-issues';
import { ALL_STAGES } from '../inspection-stages';
import { latestDashboardReading } from '../dashboard-reading';
import type { PhotoV2 } from '../photo-progress';

const ph = (angle: string, detectedInterior: string | null, over: Partial<PhotoV2> = {}): PhotoV2 => ({ id: `${angle}-${detectedInterior}`, angle, kind: 'interior', seq: 1, validation: 'valide', detectedFace: null, rejectReason: null, detectedInterior, ...over });

describe('vue de l\'intérieur : l\'IA décide, pas la vue visée', () => {
  it('vue reconnue en priorité, sinon la vue visée, sinon rien', () => {
    expect(effectiveInteriorAngle(ph('siege_avant_gauche', 'coffre_interieur'))).toBe('coffre_interieur');
    expect(effectiveInteriorAngle(ph('siege_avant_gauche', null))).toBe('siege_avant_gauche');
    expect(effectiveInteriorAngle(ph('avant', null, { kind: 'face' }))).toBeNull();
    expect(effectiveInteriorAngle(ph('autre', null))).toBeNull();
  });
  it('BUG corrigé : une photo de COFFRE prise alors que l\'app visait les sièges avant couvre le coffre, pas les sièges', () => {
    const c = computeStationCoverage([ph('siege_avant_gauche', 'coffre_interieur')], [], 'i1', INTERIOR_ANGLES, 'interior', effectiveInteriorAngle);
    expect(c.covered).toEqual(['coffre_interieur']);
    expect(c.covered).not.toContain('siege_avant_gauche');
  });
  it('à la fin, les sièges avant sont signalés « manquants » (l\'employé voit tout de suite ce qui n\'est pas pris)', () => {
    const photos = [ph('tableau_de_bord', 'tableau_de_bord'), ph('siege_avant_gauche', 'coffre_interieur'), ph('banquette_arriere', 'banquette_arriere')];
    const issues = inspectionIssues({ photos, queue: [], inspectionId: 'i1', stages: { inspectBody: false, inspectWheels: false, inspectInterior: true }, withInteriorPhotos: true });
    expect(issues).toEqual([{ stage: 'interior', angle: 'siege_avant_gauche', kind: 'missing', reason: null }]);
  });
  it('le tableau de bord est reconnu même s\'il a été pris sous une autre vue : le compteur est lu', () => {
    expect(latestDashboardReading([ph('coffre_interieur', 'tableau_de_bord', { readOdometer: 12000, readFuel: 3 })])).toEqual({ km: 12000, fuel: 3 });
    expect(latestDashboardReading([ph('tableau_de_bord', 'coffre_interieur', { readOdometer: 999 })])).toBeNull();
  });
  it('dernière vue reconnue par l\'IA (photos refusées et vues non reconnues ignorées)', () => {
    expect(latestRecognizedInterior([ph('a', 'tableau_de_bord'), ph('b', 'coffre_interieur'), ph('c', 'banquette_arriere', { validation: 'refusee' }), ph('d', null)])).toBe('coffre_interieur');
    expect(latestRecognizedInterior([])).toBeNull();
  });
  it('photo en attente d\'envoi : prise provisoirement pour la vue visée', () => {
    const c = computeStationCoverage([], [{ inspectionId: 'i1', angle: 'coffre_interieur', kind: 'interior', seq: 1 } as never], 'i1', INTERIOR_ANGLES, 'interior', effectiveInteriorAngle);
    expect(c.provisional).toEqual(['coffre_interieur']);
  });
  it('photo refusée, vue d\'origine à reprendre avec la raison', () => {
    const c = computeStationCoverage([ph('coffre_interieur', 'coffre_interieur', { validation: 'refusee', rejectReason: 'too_dark' })], [], 'i1', INTERIOR_ANGLES, 'interior', effectiveInteriorAngle);
    expect(c.refused).toEqual({ coffre_interieur: 'too_dark' });
    expect(ALL_STAGES.inspectInterior).toBe(true);
  });
});
