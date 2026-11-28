import { parseCsv, REFERENCE_CASES, REFERENCE_HEADER, templateCsv, toServerRows, validateReferenceCsv } from '../../../../supabase/functions/_shared/reference-prices';

const HEADER = REFERENCE_HEADER.join(',');
const GOOD = 'Casablanca,SUV,portiere,rayure,profonde,peinture_element,900,1100,1400,4,2026-12-05';
const TODAY = new Date('2026-12-20T10:00:00Z');

describe('fichier de prix de référence', () => {
  it('accepte l\'exemple de la mission et normalise le vocabulaire', () => {
    const result = validateReferenceCsv(`${HEADER}\n${GOOD}\n`, TODAY);
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.rows[0]).toEqual({ city: 'Casablanca', category: 'suv', zone: 'portiere', type: 'rayure', severity: 'grave', repair: 'peinture_element', low: 900, median: 1100, high: 1400, samples: 4, date: '2026-12-05', source: 'devis_garages', confidence: 'haute' });
  });

  it('accepte « Économique », une ville vide (prix national) et le point-virgule', () => {
    const result = validateReferenceCsv(`${HEADER.replace(/,/g, ';')}\n;Économique;pare_chocs;fissure;profonde;remplacement_piece;1500;1800;2400;6;2026-11-01\n`, TODAY);
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.rows[0]).toMatchObject({ city: null, category: 'economique', zone: 'pare_chocs', severity: 'grave' });
  });

  it('refuse le fichier ENTIER et cite chaque ligne fautive (numéro de ligne du fichier)', () => {
    const bad = [
      HEADER, GOOD,
      'Casablanca,Bateau,portiere,rayure,profonde,peinture_element,900,1100,1400,4,2026-12-05',
      'Casablanca,SUV,portiere,rayure,profonde,peinture_element,900,800,1400,4,2026-12-05',
      'Casablanca,SUV,capot,bosse,legere,debosselage,-5,300,400,0,2026-13-45',
      'Casablanca,SUV,siege,tache,legere,nettoyage,100,150,200,3,2027-01-01',
    ].join('\n');
    const result = validateReferenceCsv(bad, TODAY);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      const text = result.errors.join('\n');
      expect(text).toContain('ligne 3 : catégorie inconnue « Bateau »');
      expect(text).toContain('ligne 4 : il faut prix_bas ≤ prix_median ≤ prix_haut (900 ≤ 800 ≤ 1400)');
      expect(text).toContain('ligne 5 : les trois prix');
      expect(text).toContain('ligne 5 : nb_devis');
      expect(text).toContain('ligne 5 : date invalide');
      expect(text).toContain('ligne 6 : la date ne peut pas être dans le futur');
      expect(text).not.toContain('ligne 2 :');
    }
  });

  it('refuse un fichier vide, de mauvais en-têtes, ou deux lignes pour le même cas', () => {
    expect(validateReferenceCsv('', TODAY).ok).toBe(false);
    expect(validateReferenceCsv('a,b,c\n1,2,3', TODAY).ok).toBe(false);
    const twice = validateReferenceCsv(`${HEADER}\n${GOOD}\n${GOOD.replace('900,1100,1400', '950,1150,1450')}\n`, TODAY);
    expect(twice.ok).toBe(false);
    if (!twice.ok) expect(twice.errors[0]).toContain('même cas que la ligne 2');
  });

  it('découpe les guillemets et ignore les lignes vides', () => {
    expect(parseCsv('a,"b,c",d\n\n1,2,3\n')).toEqual([{ line: 1, cells: ['a', 'b,c', 'd'] }, { line: 3, cells: ['1', '2', '3'] }]);
  });

  it('traduit les lignes au format attendu par la fonction serveur', () => {
    const result = validateReferenceCsv(`${HEADER}\n${GOOD}\n`, TODAY);
    if (result.ok) expect(toServerRows(result.rows)[0]).toMatchObject({ ville: 'Casablanca', categorie: 'suv', gravite: 'grave', prix_median: 1100, nb_devis: 4 });
  });

});

describe('colonnes facultatives « source » et « confiance »', () => {
  const HEADER_PLUS = `${HEADER},source,confiance`;
  it('acceptées, enregistrées ; par défaut devis_garages et haute', () => {
    const result = validateReferenceCsv(`${HEADER_PLUS}\n${GOOD},recherche_web,basse\nCasablanca,SUV,capot,bosse,moyenne,debosselage_peinture,1100,1300,1700,3,2026-11-05,,\n`, TODAY);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.rows[0]).toMatchObject({ source: 'recherche_web', confidence: 'basse' });
      expect(result.rows[1]).toMatchObject({ source: 'devis_garages', confidence: 'haute' });
      expect(toServerRows(result.rows)[0]).toMatchObject({ source: 'recherche_web', confiance: 'basse' });
    }
  });
  it('le fichier à 11 colonnes reste accepté', () => {
    expect(validateReferenceCsv(`${HEADER}\n${GOOD}\n`, TODAY).ok).toBe(true);
  });
  it('une valeur inconnue refuse le fichier entier, avec le numéro de ligne', () => {
    const result = validateReferenceCsv(`${HEADER_PLUS}\n${GOOD},internet,haute\n${GOOD.replace('SUV', 'Luxe')},recherche_web,peut-etre\n`, TODAY);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.errors.join('\n')).toMatch(/ligne 2 : source inconnue « internet ».*[\s\S]*ligne 3 : confiance inconnue « peut-etre »/);
  });
  it('un en-tête de colonnes supplémentaires erroné est refusé', () => {
    expect(validateReferenceCsv(`${HEADER},confiance,source\n${GOOD},haute,devis_garages\n`, TODAY).ok).toBe(false);
  });
});

describe('fichier modèle : 10 cas × 2 catégories', () => {
  it('15 lignes par catégorie (les cas 5, 8, 9 et 10 en ont plusieurs), 30 au total', () => {
    expect(new Set(REFERENCE_CASES.map((c) => c.id)).size).toBe(10);
    expect(REFERENCE_CASES).toHaveLength(15);
    const lines = templateCsv().trim().split('\n');
    expect(lines).toHaveLength(31);
    expect(lines[0]).toBe(HEADER);
    expect(lines.filter((l) => l.includes(',Économique,'))).toHaveLength(15);
    expect(lines.filter((l) => l.includes(',SUV,'))).toHaveLength(15);
  });

  it('la bosse importante (profonde) figure avec peinture ET avec remplacement', () => {
    const deep = REFERENCE_CASES.filter((c) => c.type === 'bosse' && c.severity === 'profonde');
    expect(deep.map((c) => c.repair).sort()).toEqual(['debosselage_peinture', 'remplacement_piece']);
  });

  it('chaque ligne du modèle n\'attend plus que les prix, le nombre de devis et la date', () => {
    const lines = templateCsv().trim().split('\n').slice(1);
    for (const line of lines) {
      const filled = line.replace(/,{5}$/, ',100,150,200,3,2026-11-05').replace(/,,,,,$/, ',100,150,200,3,2026-11-05');
      expect(validateReferenceCsv(`${HEADER}\n${filled}\n`, TODAY)).toMatchObject({ ok: true });
    }
  });
});
