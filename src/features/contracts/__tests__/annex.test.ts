import { appendAnnex, buildDepartureAnnexSheet, escapeHtml } from '../annex';
import { buildContractHtml } from '../contract-pdf';
import { sampleContract } from '../sample-contract';
import type { HandwrittenSignature } from '@/features/signatures/signature';

const signature: HandwrittenSignature = { v: 1, width: 200, height: 80, paths: ['M 10 10 L 100 60 L 150 20'] };
const values = {
  km_depart: '48230', carburant_depart: '75 %', dommages_depart: 'Capot — rayure (Léger)\nToit — bosse (Grave)', dommages_zones_depart: 'capot,toit,calandre',
  equipements_depart: 'Roue de secours : présent\nCric : MANQUANT', proprete_depart: 'Intérieur sale · Extérieur propre', odeur_tabac_depart: 'Oui',
};
const sheet = buildDepartureAnnexSheet({ values, contractNumber: 'CT-1', vehicle: 'Dacia Sandero · 1-A-1', clientName: 'Imad <b>', clientSignature: signature, clientSignedAtLabel: '1 déc. 09:30' });

describe('annexe « État du véhicule au départ »', () => {
  it('contient la carte des dommages, les équipements, la propreté, le tabac, le kilométrage, le carburant et la signature', () => {
    expect(sheet).toContain('État du véhicule au départ');
    expect(sheet).toContain('Capot — rayure (Léger)');
    expect(sheet).toContain('Roue de secours : présent');
    expect(sheet).toContain('Cric : MANQUANT');
    expect(sheet).toContain('Intérieur sale');
    expect(sheet).toContain('Odeur de tabac</b> : Oui');
    expect(sheet).toContain('48230 km');
    expect(sheet).toContain('75 %');
    expect(sheet).toContain('<svg');
    expect(sheet).toContain('1 déc. 09:30');
  });

  it('surligne les zones touchées sur la carte et liste les autres zones', () => {
    expect(sheet).toMatch(/background:#FBE3E0[^>]*>Capot</);
    expect(sheet).toMatch(/background:#FBE3E0[^>]*>Toit</);
    expect(sheet).toContain('Autres zones : Calandre');
    expect(sheet).not.toMatch(/background:#FBE3E0[^>]*>Coffre</);
  });

  it('échappe les textes et n\'invente rien quand les données manquent', () => {
    expect(sheet).toContain('Imad &lt;b&gt;');
    expect(sheet).not.toContain('<b>Imad');
    const empty = buildDepartureAnnexSheet({ values: {}, contractNumber: 'CT-2', vehicle: 'x', clientName: 'y', clientSignature: null, clientSignedAtLabel: null });
    expect(empty).toContain('Aucun dommage constaté');
    expect(empty).toContain('Propreté</b> : —');
    expect(empty).not.toContain('<svg');
    expect(escapeHtml('<&>')).toBe('&lt;&amp;&gt;');
  });

  it('s\'ajoute après le dernier feuillet : un seul feuillet « last », celui de l\'annexe', () => {
    const html = '<html><body><section class="sheet">a</section><section class="sheet last">b</section><script>x</script></body></html>';
    const out = appendAnnex(html, sheet);
    expect(out.match(/class="sheet last/g)).toHaveLength(1);
    expect(out.indexOf('annex')).toBeGreaterThan(out.indexOf('>b<'));
    expect(out.indexOf('<script>')).toBeGreaterThan(out.indexOf('annex'));
  });

  it('est ajoutée à TOUS les contrats : modèle par défaut ET modèle personnalisé', () => {
    const contract = { ...sampleContract(), snapshotValues: values };
    const standard = buildContractHtml(contract, { nom: 'Agence' }, { client: signature });
    expect(standard).toContain('ANNEXE · État du véhicule au départ');
    expect(standard).toContain('Cric : MANQUANT');
    const custom = { v: 1, direction: 'ltr', blocks: [{ type: 'paragraph', text: 'Contrat sur mesure' }] };
    const customHtml = buildContractHtml(contract, { nom: 'Agence' }, { client: signature }, custom);
    expect(customHtml).toContain('Contrat sur mesure');
    expect(customHtml).toContain('ANNEXE · État du véhicule au départ');
  });
});
