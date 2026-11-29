import type { PendingEvidence } from '../../evidence-queue';
import type { PhotoV2 } from '../../photo-progress';
import { computeWheelCoverage, missingWheels, nextWheel, WHEEL_ANGLES } from '../wheels';

const photo = (angle: string, seq: number, validation: PhotoV2['validation'], rejectReason: string | null = null, kind = 'face'): PhotoV2 => ({ id: `${angle}${seq}`, angle, kind, seq, validation, detectedFace: null, rejectReason });
const queued = (angle: string, seq: number, inspectionId = 'i1', kind: PendingEvidence['kind'] = 'face') => ({ inspectionId, angle, seq, kind }) as PendingEvidence;

describe('les 4 roues', () => {
  it('les quatre roues, dans l\'ordre proposé', () => {
    expect([...WHEEL_ANGLES]).toEqual(['jante_avant_droit', 'jante_avant_gauche', 'jante_arriere_droit', 'jante_arriere_gauche']);
  });
  it('roue validée ou pas encore jugée = prise ; refusée = à reprendre avec la raison', () => {
    const c = computeWheelCoverage([photo('jante_avant_droit', 1, 'valide'), photo('jante_avant_gauche', 1, 'refusee', 'too_dark'), photo('jante_arriere_droit', 1, 'non_verifiee')], [], 'i1');
    expect(c.covered).toEqual(['jante_avant_droit', 'jante_arriere_droit']);
    expect(c.refused).toEqual({ jante_avant_gauche: 'too_dark' });
  });
  it('seule la dernière photo compte (reprise après un refus)', () => {
    expect(computeWheelCoverage([photo('jante_avant_droit', 1, 'refusee', 'blurry'), photo('jante_avant_droit', 2, 'valide')], [], 'i1').covered).toEqual(['jante_avant_droit']);
    expect(computeWheelCoverage([photo('jante_avant_droit', 1, 'valide'), photo('jante_avant_droit', 2, 'refusee', 'blurry')], [], 'i1').refused).toEqual({ jante_avant_droit: 'blurry' });
  });
  it('photo en attente d\'envoi : prise provisoirement, et prime sur un refus plus ancien ; autre inspection ignorée', () => {
    const c = computeWheelCoverage([photo('jante_avant_droit', 1, 'refusee', 'blurry')], [queued('jante_avant_droit', 2), queued('jante_arriere_droit', 1, 'autre')], 'i1');
    expect(c.provisional).toEqual(['jante_avant_droit']);
    expect(c.refused).toEqual({});
    expect(c.covered).toEqual([]);
  });
  it('les photos de la voiture et les gros plans ne comptent pas pour les roues', () => {
    expect(computeWheelCoverage([photo('avant', 1, 'valide'), photo('jante_avant_droit', 1, 'valide', null, 'closeup')], [queued('avant', 1)], 'i1')).toEqual({ covered: [], provisional: [], refused: {} });
  });
  it('roue suivante : celle choisie, sinon la première qui manque, sinon fini', () => {
    const none = { covered: [], provisional: [] };
    expect(nextWheel(none, null)).toBe('jante_avant_droit');
    expect(nextWheel(none, 'jante_arriere_gauche')).toBe('jante_arriere_gauche');
    expect(nextWheel({ covered: ['jante_avant_droit'], provisional: ['jante_avant_gauche'] }, null)).toBe('jante_arriere_droit');
    expect(nextWheel({ covered: [...WHEEL_ANGLES], provisional: [] }, null)).toBeNull();
    expect(missingWheels({ covered: ['jante_avant_droit'], provisional: [] })).toHaveLength(3);
  });
});
