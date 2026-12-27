import { applyPick } from '../period-picker';

const P = { from: '2030-06-10', to: '2030-06-12' };

describe('choix de période dans le calendrier', () => {
  it('« Du » : change le départ ; le retour suit s’il passe avant', () => {
    expect(applyPick(P, 'from', '2030-06-11')).toEqual({ from: '2030-06-11', to: '2030-06-12' });
    expect(applyPick(P, 'from', '2030-06-15')).toEqual({ from: '2030-06-15', to: '2030-06-15' });
  });
  it('« Au » : change le retour ; avant le départ, il devient le départ', () => {
    expect(applyPick(P, 'to', '2030-06-20')).toEqual({ from: '2030-06-10', to: '2030-06-20' });
    expect(applyPick(P, 'to', '2030-06-08')).toEqual({ from: '2030-06-08', to: '2030-06-08' });
  });
});
