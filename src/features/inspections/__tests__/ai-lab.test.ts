import { parseLabResult } from '../ai-lab';

jest.mock('@/lib/supabase', () => ({ getSupabase: jest.fn() }));

describe('banc d\'essai IA : lecture du résultat du serveur', () => {
  it('lit les dommages (zone, type, gravité, confiance, « à vérifier », cadre)', () => {
    const r = parseLabResult({ ok: true, mode: 'carrosserie', model: 'm', promptVersion: 'p', costUsd: 0.002, findings: [{ zone: 'capot', type: 'bosse', severity: 'leger', confidence: 0.6, toVerify: true, bbox: { x: 0.1, y: 0.2, w: 0.3, h: 0.4 } }, { zone: 'x' }] });
    expect(r?.findings).toEqual([{ zone: 'capot', type: 'bosse', severity: 'leger', confidence: 0.6, toVerify: true, isNew: true, bbox: { x: 0.1, y: 0.2, w: 0.3, h: 0.4 } }]);
    expect(r?.costUsd).toBe(0.002);
  });
  it('comparaison : « nouveau » ou « déjà présent » est conservé', () => {
    const r = parseLabResult({ ok: true, mode: 'comparaison', model: 'm', findings: [{ zone: 'capot', type: 'bosse', severity: 'leger', confidence: 0.9, toVerify: false, isNew: false, bbox: null }] });
    expect(r?.findings?.[0].isNew).toBe(false);
  });
  it('lit la propreté de l\'intérieur', () => {
    expect(parseLabResult({ ok: true, mode: 'interieur', model: 'm', interior: { cleanliness: 'sale', view: 'sieges_avant', lighting: 'ok', sharp: true } })?.interior?.cleanliness).toBe('sale');
  });
  it('refuse une réponse en erreur ou inutilisable', () => {
    expect(parseLabResult({ ok: false, error: 'not_allowed' })).toBeNull();
    expect(parseLabResult(null)).toBeNull();
    expect(parseLabResult({ ok: true, mode: 'autre', model: 'm' })).toBeNull();
  });
});
