import { buildReportHtml, escapeHtml, type ReportInput } from '../report';

const labels = { title: 'Rapport de retour', vehicle: 'Voiture', customer: 'Client', rental: 'Location', period: 'Période', damages: 'Dommages', lines: 'Retenue', retained: 'Retenu', returned: 'Restitué', due: 'Reste à payer', before: 'Départ', after: 'Retour', signedBy: 'Vu par', noLines: 'Aucune ligne', kmLabel: 'Km', fuelLabel: 'Carburant', generatedAt: 'Généré le', sealNote: 'Empreinte enregistrée par le serveur' };
const base: ReportInput = {
  rtl: false, agencyName: 'Agence <A>', vehicle: 'Dacia Sandero', plate: '68013 | ب | 72', customer: 'Imad "B"', rentalNumber: 'RES-1', period: '1 → 10 déc.',
  damages: [{ title: 'Portière — rayure', severity: 'Profonde', beforeUrl: 'https://x.test/a.jpg', beforeAt: '1 déc. 09:12', afterUrl: 'javascript:alert(1)', afterAt: '10 déc. 18:40' }],
  lines: [{ title: 'Rayure', basis: 'Barème : rayure profonde', amount: '800 MAD', enabled: true }, { title: 'Ligne désactivée', basis: '', amount: '999 MAD', enabled: false }],
  retained: '800 MAD', returned: '1 200 MAD', due: null, km: '48 230 → 49 470', fuel: '3/4 → 1/2', clientSigned: '10 déc. 18:52', generatedAt: '10 déc.', labels,
};

describe('rapport de retour', () => {
  it('échappe tout texte (aucune injection)', () => {
    expect(escapeHtml('<b>"x"&\'</b>')).toBe('&lt;b&gt;&quot;x&quot;&amp;&#39;&lt;/b&gt;');
    const html = buildReportHtml(base);
    expect(html).toContain('Agence &lt;A&gt;');
    expect(html).toContain('Imad &quot;B&quot;');
    expect(html).not.toContain('<A>');
  });
  it('n\'accepte que des images https (pas de javascript:)', () => {
    const html = buildReportHtml(base);
    expect(html).toContain('src="https://x.test/a.jpg"');
    expect(html).not.toContain('javascript:');
  });
  it('affiche les lignes actives, les totaux, la signature et la note de scellement ; ignore les lignes désactivées', () => {
    const html = buildReportHtml(base);
    expect(html).toContain('800 MAD');
    expect(html).not.toContain('999 MAD');
    expect(html).toContain('Vu par');
    expect(html).toContain('Empreinte enregistrée par le serveur');
    expect(html).not.toContain('Reste à payer');
  });
  it('affiche « reste à payer » seulement s\'il y en a, et passe en RTL pour l\'arabe', () => {
    const html = buildReportHtml({ ...base, due: '687,50 MAD', rtl: true, lines: [] });
    expect(html).toContain('687,50 MAD');
    expect(html).toContain('dir="rtl"');
    expect(html).toContain('Aucune ligne');
  });
});
