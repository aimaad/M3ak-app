import { ALL_STAGES, nextStep, withStage } from '../inspection-stages';

describe('parties de l\'inspection (choisies par le propriétaire)', () => {
  it('toutes actives : carrosserie, puis roues, puis intérieur avec photos', () => {
    expect(nextStep('start', ALL_STAGES)).toEqual({ route: '/inspection/tour', photos: true });
    expect(nextStep('body', ALL_STAGES)).toEqual({ route: '/inspection/roues', photos: true });
    expect(nextStep('wheels', ALL_STAGES)).toEqual({ route: '/inspection/interieur', photos: true });
  });
  it('sans carrosserie : on démarre par les roues', () => {
    const p = { ...ALL_STAGES, inspectBody: false };
    expect(nextStep('start', p)).toEqual({ route: '/inspection/roues', photos: true });
  });
  it('sans roues : de la carrosserie directement à l\'intérieur', () => {
    const p = { ...ALL_STAGES, inspectWheels: false };
    expect(nextStep('body', p)).toEqual({ route: '/inspection/interieur', photos: true });
  });
  it('sans intérieur : l\'écran « intérieur » reste (kilométrage, carburant, analyse) mais sans les 4 photos', () => {
    const p = { ...ALL_STAGES, inspectInterior: false };
    expect(nextStep('wheels', p)).toEqual({ route: '/inspection/interieur', photos: false });
    expect(nextStep('body', { ...p, inspectWheels: false })).toEqual({ route: '/inspection/interieur', photos: false });
  });
  it('intérieur seul : on démarre directement par l\'intérieur', () => {
    expect(nextStep('start', { inspectBody: false, inspectWheels: false, inspectInterior: true })).toEqual({ route: '/inspection/interieur', photos: true });
  });
  it('au moins une partie doit rester active', () => {
    expect(withStage(ALL_STAGES, 'inspectBody', false)).toEqual({ inspectBody: false, inspectWheels: true, inspectInterior: true });
    expect(withStage({ inspectBody: false, inspectWheels: false, inspectInterior: true }, 'inspectInterior', false)).toBeNull();
    expect(withStage({ inspectBody: true, inspectWheels: false, inspectInterior: false }, 'inspectWheels', true)).toEqual({ inspectBody: true, inspectWheels: true, inspectInterior: false });
  });
});
