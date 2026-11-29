import type { PendingEvidence } from '../evidence-queue';
import { ALL_STAGES } from '../inspection-stages';
import { INTERIOR_ANGLES, inspectionIssues, redoRoute, stuckUploads } from '../photo-issues';
import type { PhotoV2 } from '../photo-progress';

const photo = (angle: string, kind: string, validation: PhotoV2['validation'] = 'valide', rejectReason: string | null = null, detectedFace: string | null = null, seq = 1): PhotoV2 => ({ id: `${angle}${seq}`, angle, kind, seq, validation, detectedFace, rejectReason });
const queued = (angle: string, kind: PendingEvidence['kind'], seq = 1) => ({ inspectionId: 'i1', angle, kind, seq }) as PendingEvidence;

const body = (skip: string[] = []) => ['avant', 'avant_droit', 'lateral_droit', 'arriere_droit', 'arriere', 'arriere_gauche', 'lateral_gauche', 'avant_gauche'].filter((a) => !skip.includes(a)).map((a) => photo(a, 'face', 'valide', null, a === 'lateral_droit' ? 'droite' : a === 'lateral_gauche' ? 'gauche' : a));
const wheels = ['jante_avant_droit', 'jante_avant_gauche', 'jante_arriere_droit', 'jante_arriere_gauche'].map((a) => photo(a, 'face'));
const interior = INTERIOR_ANGLES.map((a) => photo(a, 'interior'));
const args = (photos: PhotoV2[], over: object = {}) => ({ photos, queue: [] as PendingEvidence[], inspectionId: 'i1', stages: ALL_STAGES, withInteriorPhotos: true, ...over });

describe('bilan des photos à refaire', () => {
  it('tout est bon : aucun problème', () => {
    expect(inspectionIssues(args([...body(), ...wheels, ...interior]))).toEqual([]);
  });
  it('photo refusée par le serveur : à refaire, avec la raison', () => {
    const issues = inspectionIssues(args([...body(['avant_gauche']), photo('avant_gauche', 'face', 'refusee', 'blurry'), ...wheels, ...interior]));
    expect(issues).toEqual([{ stage: 'body', angle: 'avant_gauche', kind: 'refused', reason: 'blurry' }]);
  });
  it('roue et intérieur refusés ou manquants, dans l\'ordre carrosserie → roues → intérieur', () => {
    const issues = inspectionIssues(args([...body(), photo('jante_avant_droit', 'face', 'refusee', 'too_dark'), ...wheels.slice(1), ...interior.slice(0, 3)]));
    expect(issues).toEqual([
      { stage: 'wheels', angle: 'jante_avant_droit', kind: 'refused', reason: 'too_dark' },
      { stage: 'interior', angle: INTERIOR_ANGLES[3], kind: 'missing', reason: null },
    ]);
  });
  it('photos encore en route : pas un problème', () => {
    const issues = inspectionIssues({ ...args([...body(['arriere']), ...wheels, ...interior]), queue: [queued('arriere', 'face')] });
    expect(issues).toEqual([]);
  });
  it('parties désactivées par le propriétaire : jamais signalées', () => {
    expect(inspectionIssues(args([], { stages: { inspectBody: false, inspectWheels: false, inspectInterior: true } })).map((i) => i.stage)).toEqual(Array(INTERIOR_ANGLES.length).fill('interior'));
    expect(inspectionIssues(args([...body()], { stages: { inspectBody: true, inspectWheels: false, inspectInterior: false } }))).toEqual([]);
    expect(inspectionIssues(args([...body(), ...wheels], { withInteriorPhotos: false }))).toEqual([]);
  });
  it('mode libre : la face reconnue compte, pas le côté visé', () => {
    const photos = [...body(['arriere']), photo('avant', 'face', 'valide', null, 'arriere', 2), ...wheels, ...interior];
    expect(inspectionIssues(args(photos))).toEqual([]);
  });
  it('itinéraire pour refaire une photo', () => {
    expect(redoRoute({ stage: 'body' })).toBe('/inspection/tour');
    expect(redoRoute({ stage: 'wheels' })).toBe('/inspection/roues');
    expect(redoRoute({ stage: 'interior' })).toBe('/inspection/interieur');
  });
  it('photos coincées dans la file d\'envoi', () => {
    const q = [{ ...queued('avant', 'face'), blocked: true }, { ...queued('arriere', 'face'), blocked: false }, { ...queued('avant', 'face'), inspectionId: 'autre', blocked: true }] as PendingEvidence[];
    expect(stuckUploads(q, 'i1')).toBe(1);
  });
});
