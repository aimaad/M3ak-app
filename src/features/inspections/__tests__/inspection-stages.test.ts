import { ALL_STAGES, nextStep, withStage } from '../inspection-stages';

describe('parties de l\'inspection (choisies par le propriétaire)', () => {
  it('toutes actives : carrosserie (roues comprises), puis intérieur avec photos — plus d\'étape « roues » à part', () => {
    expect(nextStep('start', ALL_STAGES)).toEqual({ route: '/inspection/tour', photos: true });
    expect(nextStep('body', ALL_STAGES)).toEqual({ route: '/inspection/interieur', photos: true });
  });
  it('sans intérieur : l\'écran « intérieur » reste (kilométrage, carburant, analyse) mais sans les 4 photos', () => {
    const p = { ...ALL_STAGES, inspectInterior: false };
    expect(nextStep('body', p)).toEqual({ route: '/inspection/interieur', photos: false });
  });
  it('intérieur seul : on démarre directement par l\'intérieur', () => {
    expect(nextStep('start', { inspectBody: false, inspectInterior: true })).toEqual({ route: '/inspection/interieur', photos: true });
  });
  it('au moins une partie doit rester active', () => {
    expect(withStage(ALL_STAGES, 'inspectBody', false)).toEqual({ inspectBody: false, inspectInterior: true });
    expect(withStage({ inspectBody: false, inspectInterior: true }, 'inspectInterior', false)).toBeNull();
    expect(withStage({ inspectBody: true, inspectInterior: false }, 'inspectInterior', true)).toEqual({ inspectBody: true, inspectInterior: true });
  });
});
