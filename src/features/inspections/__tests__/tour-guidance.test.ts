import {
  angleDiff, correctedYawOffset, emptyProgress, faceCenter, faceFromYaw, greenFaces, guide, isTourComplete, manualMode, nextFace, recordValidated,
} from '../tour-guidance';

const still = { relativeYaw: 0, rotationDps: 2, stableMs: 600, lightOk: true };

describe('guidage du tour', () => {
  it('calcule les écarts d\'angle en prenant le chemin le plus court', () => {
    expect(angleDiff(10, 350)).toBe(20);
    expect(angleDiff(350, 10)).toBe(-20);
  });

  it('reconnaît la face selon le cap', () => {
    expect(faceFromYaw(3).face).toBe('avant');
    expect(faceFromYaw(92).face).toBe('droite');
    expect(faceFromYaw(358).face).toBe('avant');
    expect(faceFromYaw(-45, -1).face).toBe('avant_droit');
  });

  it('passe à la face suivante après 3 photos validées', () => {
    let p = emptyProgress();
    expect(nextFace(p)).toBe('avant');
    for (let i = 0; i < 3; i++) p = recordValidated(p, 'avant');
    expect(greenFaces(p)).toEqual(['avant']);
    expect(nextFace(p)).toBe('avant_droit');
  });

  it('ne dépasse pas 3 et termine le tour quand les 8 faces sont vertes', () => {
    let p = emptyProgress();
    for (const face of Object.keys(p) as (keyof typeof p)[]) for (let i = 0; i < 5; i++) p = recordValidated(p, face);
    expect(p.avant).toBe(3);
    expect(isTourComplete(p)).toBe(true);
    expect(guide(p, still).key).toBe('tour.done');
  });

  it('déclenche la prise seulement si on est bien placé, stable, éclairé et lent', () => {
    const p = emptyProgress();
    expect(guide(p, still)).toMatchObject({ key: 'tour.capturing', shouldCapture: true, face: 'avant' });
    expect(guide(p, { ...still, rotationDps: 80 }).key).toBe('tour.slowDown');
    expect(guide(p, { ...still, relativeYaw: 120 }).key).toBe('tour.moveToFace');
    expect(guide(p, { ...still, lightOk: false }).key).toBe('tour.tooDark');
    expect(guide(p, { ...still, stableMs: 100 })).toMatchObject({ key: 'tour.holdStill', shouldCapture: false });
  });

  it('recale le gyroscope sur la face reconnue par le serveur', () => {
    // le gyroscope dit 20° (face « avant ») mais le serveur voit « avant_droit » (45°) : on décale de 25°
    const offset = correctedYawOffset(0, 20, 'avant_droit');
    expect(offset).toBeCloseTo(25);
    expect(faceFromYaw(20 + offset).face).toBe('avant_droit');
    expect(faceCenter('avant_droit')).toBe(45);
  });

  it('bascule en mode manuel sans IA', () => {
    expect(manualMode(false)).toEqual({ autoCapture: false, serverValidation: false });
    expect(manualMode(true)).toEqual({ autoCapture: true, serverValidation: true });
  });
});
