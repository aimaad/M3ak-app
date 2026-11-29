import { closeupAdvice, closeupShotCount } from '../closeup-advice';

const f = (over: Partial<Parameters<typeof closeupAdvice>[0]> = {}) => ({ decision: 'propose' as const, toVerify: false, manual: false, closeupPhotoId: null, ...over });

describe('gros plans autour des détections', () => {
  it('détection douteuse non tranchée : gros plan SUGGÉRÉ (jamais imposé avant de décider)', () => {
    expect(closeupAdvice(f({ toVerify: true }))).toBe('suggest');
  });
  it('détection sûre non tranchée : aucun conseil', () => {
    expect(closeupAdvice(f())).toBeNull();
  });
  it('ajout à la main, ou gros plan déjà pris : pas de suggestion', () => {
    expect(closeupAdvice(f({ toVerify: true, manual: true }))).toBeNull();
    expect(closeupAdvice(f({ toVerify: true, closeupPhotoId: 'p1' }))).toBeNull();
  });
  it('confirmé : gros plan exigé tant qu\'il manque, puis fait', () => {
    expect(closeupAdvice(f({ decision: 'confirme' }))).toBe('required');
    expect(closeupAdvice(f({ decision: 'confirme', closeupPhotoId: 'p1' }))).toBe('done');
  });
  it('écarté par l\'employé : plus de conseil', () => {
    expect(closeupAdvice(f({ decision: 'ecarte' as never, toVerify: true }))).toBeNull();
  });
  it('détection douteuse : deux photos (la seconde décalée) pour écarter les reflets', () => {
    expect(closeupShotCount(true)).toBe(2);
    expect(closeupShotCount(false)).toBe(1);
  });
});
