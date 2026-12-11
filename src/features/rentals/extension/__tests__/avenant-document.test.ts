import { buildDocumentHtml } from '@/features/documents/doc-html';

import { avenantDocument } from '../avenant-document';
import type { Avenant } from '../model';

jest.mock('expo-print', () => ({ printToFileAsync: jest.fn() }));
jest.mock('@/features/agency/api', () => ({ AGENCY_ASSETS_BUCKET: 'agency-assets' }));
jest.mock('@/features/signatures/api', () => ({ loadSignature: jest.fn() }));
jest.mock('@/features/storage/api', () => ({ loadImageForPdf: jest.fn(), uploadFile: jest.fn() }));
jest.mock('@/lib/supabase', () => ({ getSupabase: jest.fn() }));

const base: Avenant = { id: 'a', rentalId: 'r', numero: 1, oldEnd: '2032-01-14T10:00:00Z', newEnd: '2032-01-16T10:00:00Z', extraDays: 2, amount: 600, amountsVisible: true, mode: 'distance', pay: 'au_retour', status: 'accord_distance', signedAt: null, agreedAt: '2032-01-12T09:30:00Z', createdByFirstName: 'Sara', clientSignaturePath: null };
const input = { avenant: base, rentalNumero: 'RES-2032-00001', customerName: 'Client Un', vehicleLabel: 'Dacia Logan', plate: '1 | A | 1', agency: { nom: 'Agence A' }, employeeFirstName: 'Sara' };

describe('avenant (PDF)', () => {
  it('porte le prix, les deux dates et le nom de l\'employé pour un accord à distance', () => {
    const doc = avenantDocument(input);
    const html = buildDocumentHtml(doc);
    expect(doc.title).toBe('Avenant n°1 au contrat de location');
    expect(html).toContain('600 MAD');
    expect(html).toContain('enregistré par Sara');
    expect(html).toContain('signature au retour');
    expect(html).toContain('La caution ne change pas');
  });
  it('plaque dans l\'ordre numéro | lettre | région, nom de voiture normalisé, heure du Maroc écrite', () => {
    const doc = avenantDocument({ ...input, vehicleLabel: 'DACIA LOGAN', plate: '8921-ب-14' });
    const car = doc.rows.find((r) => r.label === 'Véhicule')?.value ?? '';
    expect(car).toBe('Dacia Logan · \u20668921 | ب | 14\u2069');
    expect(doc.rows.find((r) => r.label === 'Nouveau retour prévu')?.value).toContain('(heure du Maroc)');
  });
  it('signé sur place : la mention le dit', () => {
    const doc = avenantDocument({ ...input, avenant: { ...base, mode: 'present', status: 'signe', signedAt: '2032-01-12T09:31:00Z' } });
    expect(doc.rows.find((r) => r.label === 'Accord')?.value).toContain('Signé par le client');
  });
  it('sans montant (non visible) : aucune ligne de prix', () => {
    const doc = avenantDocument({ ...input, avenant: { ...base, amount: null } });
    expect(doc.rows.some((r) => r.label === 'À payer en plus')).toBe(false);
  });
  it('échappe le texte HTML', () => {
    const html = buildDocumentHtml(avenantDocument({ ...input, customerName: '<b>x</b>' }));
    expect(html).not.toContain('<b>x</b>');
  });
});
