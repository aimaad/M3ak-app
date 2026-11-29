import { appendAnnex, buildDamageTariffSheet, buildDepartureAnnexSheet, escapeHtml } from '../annex';
import { serializeDepartureTariff } from '@/features/return/tariff';
import { defaultOptions, parseOptions, templateFromOptions } from '../contract-options';
import { parseTemplate } from '../template';
import { buildContractHtml, resolveTemplate, templateShowsDepartureState } from '../contract-pdf';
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

  it('n\'est PAS répétée quand le contrat montre déjà l\'état du véhicule (modèle par défaut) : une feuille de moins à imprimer', () => {
    const contract = { ...sampleContract(), snapshotValues: values };
    const standard = buildContractHtml(contract, { nom: 'Agence' }, { client: signature });
    expect(standard).not.toContain('ANNEXE · État du véhicule au départ');
    // L'information reste sur la première feuille du contrat.
    expect(standard).toContain('Cric : MANQUANT');
    expect(standard.match(/<section class="sheet/g)).toHaveLength(2);
  });
  it('reste ajoutée à un modèle sur mesure qui ne montre pas l\'état du véhicule : l\'état est toujours signé avec le contrat', () => {
    const contract = { ...sampleContract(), snapshotValues: values };
    const custom = { v: 1, direction: 'ltr', blocks: [{ type: 'paragraph', text: 'Contrat sur mesure' }] };
    const customHtml = buildContractHtml(contract, { nom: 'Agence' }, { client: signature }, custom);
    expect(customHtml).toContain('Contrat sur mesure');
    expect(customHtml).toContain('ANNEXE · État du véhicule au départ');
    expect(customHtml).toContain('Cric : MANQUANT');
  });
  it('détecte si le modèle montre déjà l\'état du véhicule', () => {
    expect(templateShowsDepartureState(resolveTemplate(sampleContract(), { nom: 'Agence' }))).toBe(true);
    expect(templateShowsDepartureState({ v: 1, direction: 'ltr', blocks: [{ type: 'paragraph', text: 'x' }] } as never)).toBe(false);
  });
});

describe('annexe « Tarifs en cas de dommage » (barème signé)', () => {
  const tariff = serializeDepartureTariff({ category: 'suv', coefficient: 1.3, sha256: 'abcdef0123456789', locked: false, rows: [
    { zone: 'portiere', family: 'rayure', severity: 'leger', base: 300, amount: 400 }, { zone: 'portiere', family: 'rayure', severity: 'grave', base: 800, amount: 1050 },
    { zone: 'jante', family: 'jante', severity: 'modere', base: 500, amount: 650 },
  ] });
  const input = { values: { tarif_dommages_depart: tariff }, contractNumber: 'CT-1', vehicle: 'Dacia Duster · 1-A-1', clientName: 'Imad', clientSignature: signature, clientSignedAtLabel: '1 déc. 09:30' };

  it('affiche les prix finaux du véhicule : catégorie, coefficient, arrondi à 50', () => {
    const html = buildDamageTariffSheet(input) as string;
    expect(html).toContain('Tarifs en cas de dommage');
    expect(html).toContain('catégorie <b>SUV</b>');
    expect(html).toContain('× 1,3');
    expect(html).toContain('arrondi à 50 MAD');
    expect(html).toContain('Portière ou aile — rayure');
    expect(html).toMatch(/1[\s\u202f\u00a0]050 MAD/);
    expect(html).toContain('Empreinte du barème : abcdef012345');
  });

  it('est signé : porte la signature du client et lie le barème à la location (il ne change plus)', () => {
    const html = buildDamageTariffSheet(input) as string;
    expect(html).toContain('<svg');
    expect(html).toContain('ne change plus pour cette location');
  });

  it('le propriétaire peut ne pas joindre l\'annexe : réglage conservé, sans effet sur le modèle par défaut', () => {
    const off = { ...defaultOptions(), attachTariff: false };
    expect(parseOptions(off)?.attachTariff).toBe(false);
    expect(parseOptions({ ...off, attachTariff: undefined })?.attachTariff).toBe(true);
    expect(defaultOptions().attachTariff).toBe(true);
    expect(templateFromOptions(defaultOptions(), []).attachTariff).toBeUndefined();
    const template = templateFromOptions(off, []);
    expect(template.attachTariff).toBe(false);
    expect(parseTemplate(template)?.attachTariff).toBe(false);
    const contract = { ...sampleContract(), snapshotValues: { tarif_dommages_depart: tariff } };
    const withTariff = buildContractHtml(contract, { nom: 'Agence' }, { client: signature });
    const without = buildContractHtml(contract, { nom: 'Agence' }, { client: signature }, template);
    expect(withTariff).toContain('Tarifs en cas de dommage');
    expect(without).not.toContain('Tarifs en cas de dommage');
  });

  it('un contrat sans barème signé (ancien) n\'a pas cette annexe', () => {
    expect(buildDamageTariffSheet({ ...input, values: {} })).toBeNull();
  });

  it('avec le barème, l\'annexe d\'état n\'est plus le dernier feuillet ; le barème l\'est', () => {
    const first = buildDepartureAnnexSheet({ ...input, last: false });
    expect(first).not.toContain('sheet last');
    expect(buildDamageTariffSheet(input)).toContain('sheet last annex');
  });
});
