import { buildDocumentHtml } from '../doc-html';
import { depositReceiptDocument, paymentReceiptDocument, type ReceiptContext } from '../receipts';

jest.mock('expo-print', () => ({ printToFileAsync: jest.fn() }));
jest.mock('@/features/agency/api', () => ({ AGENCY_ASSETS_BUCKET: 'agency-assets' }));
jest.mock('@/features/storage/api', () => ({ loadImageForPdf: jest.fn(), uploadFile: jest.fn() }));
jest.mock('@/lib/supabase', () => ({ getSupabase: jest.fn() }));

const ctx: ReceiptContext = { agencyId: 'a', rentalId: 'r', rentalNumero: 'RES-2026-00049', customerName: 'Sara El Idrissi', vehicleLabel: 'Dacia Sandero', plate: '8921 | ب | 14', agencyName: 'Agence Test', details: { nom: 'Agence Test', ville: 'Casablanca' } };

describe('reçus', () => {
  it('reçu de paiement : montant, mode, date du serveur, auteur', () => {
    const html = buildDocumentHtml(paymentReceiptDocument(ctx, { id: 'p', montant: 1000, methode: 'especes', datePaiement: '2026-07-08T09:14:00Z' }, 'Karim'));
    expect(html).toContain('Reçu de paiement');
    expect(html).toContain('1 000 MAD');
    expect(html).toContain('Espèces');
    expect(html).toContain('Reçu par');
    expect(html).toContain('Karim');
    expect(html).toContain('RES-2026-00049');
    expect(html).toContain('8921 | ب | 14');
  });
  it('reçu de paiement sans auteur connu : pas de ligne « Reçu par »', () => {
    const doc = paymentReceiptDocument(ctx, { id: 'p', montant: 500, methode: 'carte', datePaiement: '2026-07-08T09:14:00Z' }, null);
    expect(doc.rows.some((r) => r.label === 'Reçu par')).toBe(false);
  });
  it('reçu de caution : montant bloqué et mode', () => {
    const html = buildDocumentHtml(depositReceiptDocument(ctx, { id: 'd', montantBloque: 2000, at: '2026-07-08T09:00:00Z', mode: 'carte' }));
    expect(html).toContain('Reçu de caution');
    expect(html).toContain('2 000 MAD');
    expect(html).toContain('Empreinte de carte bancaire');
  });
});
