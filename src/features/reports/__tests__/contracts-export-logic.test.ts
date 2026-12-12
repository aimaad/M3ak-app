import {
  buildZip, controlOf, crc32, csvCell, EXPORT_BUCKET, LINK_SECONDS, moroccoStamp, parseRequest, pathInAgency, summaryCsv, uniqueNames, zipFileName,
  type Entry, type ListedFile,
} from '../../../../supabase/functions/export-contracts/logic';

declare const __dirname: string;
declare function require(name: string): any;
const fs = require('node:fs');
const path = require('node:path');
const read = (file: string): string => fs.readFileSync(path.resolve(__dirname, '../../../../supabase/functions', file), 'utf8');

const AGENCY = 'aaaaaaaa-0000-0000-0000-000000000001';
const row = (over: Partial<ListedFile> = {}): ListedFile => ({
  kind: 'contract', contract_numero: 'CTR-2026-00001', rental_numero: 'RES-2026-00001', customer_name: 'Sara Benali', plate: '8921-ب-14',
  depart: '2026-12-01T09:00:00Z', retour: '2026-12-05T18:00:00Z', rental_status: 'terminee', contract_status: 'cloture',
  file_name: 'contrats/CTR-2026-00001.pdf', bucket: 'contract-pdfs', pdf_path: `${AGENCY}/c1/contrat.pdf`, pdf_sha256: 'a'.repeat(64), missing: false, rental_id: 'r1', ref_id: 'c1', ...over,
});

describe('demande d\'export', () => {
  const ok = { agencyId: AGENCY, from: '2026-12-01T00:00:00Z', to: '2026-12-31T00:00:00Z' };
  it('contrats par défaut ; genres dédoublonnés', () => {
    expect(parseRequest(ok)).toMatchObject({ ok: true, value: { kinds: ['contracts'] } });
    expect(parseRequest({ ...ok, kinds: ['contracts', 'avenants', 'contracts', 'receipts'] })).toMatchObject({ ok: true, value: { kinds: ['contracts', 'avenants', 'receipts'] } });
  });
  it('refuse une agence mal formée, une période à l\'envers, un genre inconnu', () => {
    expect(parseRequest({ ...ok, agencyId: 'x' })).toEqual({ ok: false, error: 'invalid_request' });
    expect(parseRequest(null)).toEqual({ ok: false, error: 'invalid_request' });
    expect(parseRequest({ ...ok, from: ok.to, to: ok.from })).toEqual({ ok: false, error: 'range_invalid' });
    expect(parseRequest({ ...ok, from: 'n\'importe quoi' })).toEqual({ ok: false, error: 'range_invalid' });
    expect(parseRequest({ ...ok, kinds: ['contracts', 'tout'] })).toEqual({ ok: false, error: 'kinds_invalid' });
    expect(parseRequest({ ...ok, kinds: [] })).toEqual({ ok: false, error: 'kinds_invalid' });
  });
});

describe('contrôle des fichiers', () => {
  it('ok, non scellé, empreinte différente, manquant', () => {
    expect(controlOf({ pdf_sha256: 'a'.repeat(64) }, 'a'.repeat(64))).toBe('ok');
    expect(controlOf({ pdf_sha256: null }, 'b'.repeat(64))).toBe('non_scelle');
    expect(controlOf({ pdf_sha256: 'a'.repeat(64) }, 'b'.repeat(64))).toBe('empreinte_differente');
    expect(controlOf({ pdf_sha256: 'a'.repeat(64) }, null)).toBe('manquant');
  });
  it('un chemin doit rester dans le dossier de l\'agence', () => {
    expect(pathInAgency(`${AGENCY}/c1/contrat.pdf`, AGENCY)).toBe(true);
    expect(pathInAgency('bbbbbbbb-0000-0000-0000-000000000002/c1/contrat.pdf', AGENCY)).toBe(false);
    expect(pathInAgency(`${AGENCY}/../autre/contrat.pdf`, AGENCY)).toBe(false);
    expect(pathInAgency(null, AGENCY)).toBe(false);
  });
});

describe('sommaire.csv', () => {
  const entries: Entry[] = [
    { row: row(), sha256: 'a'.repeat(64), control: 'ok', bytes: 10 },
    { row: row({ contract_numero: 'CTR-2026-00002', rental_numero: 'RES-2026-00002', file_name: 'contrats/CTR-2026-00002.pdf', pdf_path: null, pdf_sha256: null, missing: true }), sha256: null, control: 'manquant', bytes: 0 },
    { row: row({ kind: 'avenant', file_name: 'avenants/CTR-2026-00001_avenant_v2_e1.pdf', customer_name: 'Ali "Le Grand"; fils' }), sha256: 'c'.repeat(64), control: 'empreinte_differente', bytes: 5 },
  ];
  const csv = summaryCsv(entries);
  const lines = csv.slice(1).split('\r\n');

  it('UTF-8 avec BOM, séparateur « ; », fins de ligne Windows', () => {
    expect(csv.charCodeAt(0)).toBe(0xfeff);
    expect(lines[0]).toBe('Référence contrat;Référence location;Client;Plaque;Départ;Retour;Statut;Fichier;Empreinte SHA-256;Contrôle');
    expect(csv.endsWith('\r\n')).toBe(true);
  });
  it('une ligne par fichier avec référence contrat, référence location, client, plaque, dates, statut, fichier et empreinte', () => {
    const first = lines[1].split(';');
    expect(first.slice(0, 3)).toEqual(['CTR-2026-00001', 'RES-2026-00001', 'Sara Benali']);
    expect(first[3]).toBe('8921-ب-14');
    expect(first[7]).toBe('contrats/CTR-2026-00001.pdf');
    expect(first[8]).toBe('a'.repeat(64));
    expect(first[9]).toBe('ok');
  });
  it('dates à l\'heure du Maroc', () => {
    // Juillet : l'heure du Maroc est UTC+1 (le réglage d'hiver dépend de la base des fuseaux : le test n'en dépend pas).
    expect(moroccoStamp('2026-07-01T09:00:00Z')).toBe('2026-07-01 10:00');
    expect(summaryCsv([{ row: row({ depart: '2026-07-01T09:00:00Z', retour: '2026-07-05T17:30:00Z' }), sha256: 'a'.repeat(64), control: 'ok', bytes: 1 }])).toContain('2026-07-01 10:00;2026-07-05 18:30');
    expect(moroccoStamp(null)).toBe('');
  });
  it('contrat signé sans PDF : listé avec « PDF manquant », sans empreinte', () => {
    expect(lines[2]).toContain('CTR-2026-00002');
    expect(lines[2]).toContain('PDF manquant;;PDF manquant');
    expect(lines[2]).not.toContain('contrats/CTR-2026-00002.pdf');
  });
  it('empreinte différente signalée ; cellules avec « ; » ou guillemets protégées', () => {
    expect(lines[3].endsWith(';empreinte différente')).toBe(true);
    expect(lines[3]).toContain('"Ali ""Le Grand""; fils"');
    expect(csvCell('=SOMME(A1)')).toBe("'=SOMME(A1)");
    expect(csvCell('a;b')).toBe('"a;b"');
  });
  it('aucun montant dans le sommaire', () => {
    expect(summaryCsv(entries).toLowerCase()).not.toMatch(/mad|montant|caution|prix/);
  });
});

describe('ZIP', () => {
  const textOf = (b: Uint8Array) => new TextDecoder().decode(b);
  it('crc32 connu', () => {
    expect(crc32(new TextEncoder().encode('123456789'))).toBe(0xcbf43926);
  });
  it('structure valide : en-têtes, répertoire central, nombre de fichiers, noms en UTF-8, contenus intacts', () => {
    const files = [{ name: 'sommaire.csv', data: new TextEncoder().encode('a;b') }, { name: 'contrats/CTR-é.pdf', data: new Uint8Array([37, 80, 68, 70, 0, 255, 1]) }];
    const zip = buildZip(files, new Date(Date.UTC(2026, 11, 11, 10, 30, 0)));
    const view = new DataView(zip.buffer);
    // fin du répertoire central
    const end = zip.length - 22;
    expect(view.getUint32(end, true)).toBe(0x06054b50);
    expect(view.getUint16(end + 10, true)).toBe(2);
    const centralStart = view.getUint32(end + 16, true);
    expect(view.getUint32(centralStart, true)).toBe(0x02014b50);
    // premier fichier
    expect(view.getUint32(0, true)).toBe(0x04034b50);
    const nameLength = view.getUint16(26, true);
    expect(textOf(zip.slice(30, 30 + nameLength))).toBe('sommaire.csv');
    expect(textOf(zip.slice(30 + nameLength, 30 + nameLength + 3))).toBe('a;b');
    expect(view.getUint32(14, true)).toBe(crc32(files[0].data));
    // deuxième fichier : nom accentué, octets intacts, CRC
    const second = 30 + nameLength + 3;
    expect(view.getUint32(second, true)).toBe(0x04034b50);
    const n2 = view.getUint16(second + 26, true);
    expect(textOf(zip.slice(second + 30, second + 30 + n2))).toBe('contrats/CTR-é.pdf');
    expect([...zip.slice(second + 30 + n2, second + 30 + n2 + 7)]).toEqual([37, 80, 68, 70, 0, 255, 1]);
    expect(view.getUint16(second + 6, true) & 0x0800).toBe(0x0800);
  });
  it('un ZIP sans fichier reste valide', () => {
    const zip = buildZip([]);
    expect(zip.length).toBe(22);
    expect(new DataView(zip.buffer).getUint32(0, true)).toBe(0x06054b50);
  });
  it('noms de fichier uniques et nom du ZIP', () => {
    expect(uniqueNames(['a.pdf', 'b.pdf', 'a.pdf', 'a.pdf'])).toEqual(['a.pdf', 'b.pdf', 'a_2.pdf', 'a_3.pdf']);
    expect(zipFileName('2026-12-01T00:00:00.000Z', '2026-12-12T00:00:00.000Z')).toBe('contrats_2026-12-01_2026-12-11.zip');
  });
});

describe('fonction serveur export-contracts', () => {
  const index = read('export-contracts/index.ts');
  it('lien signé valable 1 heure, dans un bucket privé dédié', () => {
    expect(LINK_SECONDS).toBe(3600);
    expect(EXPORT_BUCKET).toBe('contract-exports');
    expect(index).toContain('createSignedUrl(path, LINK_SECONDS');
  });
  it('les droits, la période et les genres sont contrôlés par la base avec l\'identité de l\'appelant', () => {
    expect(index).toContain("supabase.rpc('contracts_export_list'");
    expect(index).toContain("supabase.rpc('log_contracts_export'");
  });
  it('rien n\'est régénéré ni scellé : aucune écriture sur les contrats ou documents', () => {
    expect(index).not.toMatch(/\.update\(|\.insert\(|\.delete\(|pdf_sha256:/);
    expect(index).not.toMatch(/expo-print|printToFile/);
  });
  it('les fichiers lus avec le rôle service restent dans le dossier de l\'agence', () => {
    expect(index).toContain('pathInAgency(row.pdf_path, agencyId)');
  });
});

describe('migration 0143', () => {
  const sql = fs.readFileSync(path.resolve(__dirname, '../../../../supabase/migrations/0143_contracts_export.sql'), 'utf8');
  it('réservée à qui voit les montants, 3 mois au plus, sans lecture directe du bucket', () => {
    expect(sql).toContain('public.can_see_amounts(p_agency_id)');
    expect(sql).toContain("interval '3 months'");
    expect(sql).not.toMatch(/create policy[^;]*contract-exports/i);
  });
});
