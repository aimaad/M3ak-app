import { groupFindings } from '../v2-report-groups';
import type { FindingV2 } from '../v2-api';

const f = (patch: Partial<FindingV2>): FindingV2 => ({ id: 'x', zone: 'capot', type: 'rayure', gravite: 'leger', confidence: 0.9, toVerify: false, photoId: null, matchesDamageId: null, closeupPhotoId: null, manual: false, decision: 'confirme', bbox: null, ...patch });

describe('rapport d\'inspection v2 : rangement des constats', () => {
  it('nouveau = confirmé sans correspondance ; déjà connu = confirmé avec correspondance', () => {
    const g = groupFindings([f({ id: 'a' }), f({ id: 'b', matchesDamageId: 'd1' }), f({ id: 'c', decision: 'ecarte' }), f({ id: 'd', decision: 'propose' })]);
    expect(g.fresh.map((x) => x.id)).toEqual(['a']);
    expect(g.known.map((x) => x.id)).toEqual(['b']);
    expect(g.discarded.map((x) => x.id)).toEqual(['c']);
    expect(g.toVerify.map((x) => x.id)).toEqual(['d']);
  });
  it('aucun constat : tout est vide', () => {
    const g = groupFindings([]);
    expect([g.fresh, g.known, g.discarded, g.toVerify].every((list) => list.length === 0)).toBe(true);
  });
});
