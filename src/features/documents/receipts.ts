import * as Print from 'expo-print';

import { AGENCY_ASSETS_BUCKET } from '@/features/agency/api';
import { PRINT_SIZE } from '@/features/contracts/template-render';
import { ShareError } from '@/features/departure/share';
import { uploadRentalDocument, type RentalDocumentKind } from '@/features/rentals/extension/api';
import { loadImageForPdf } from '@/features/storage/api';
import { displayCase } from '@/features/vehicles/detail/names';
import { isolatePlate } from '@/features/vehicles/plate-bidi';

import { withDocumentRetries } from './retry';
import { buildDocumentHtml, type DocAgency, type DocInput } from './doc-html';

const TZ = 'Africa/Casablanca';
/** Reçu partagé avec le client : toujours à l'heure du Maroc, et c'est écrit. */
const dateTime = (iso: string) => `${new Date(iso).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric', timeZone: TZ })} à ${new Date(iso).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit', timeZone: TZ })} (heure du Maroc)`;
const mad = (n: number) => `${Math.round(n).toLocaleString('fr-FR').replace(/[  ]/g, ' ')} MAD`;
const METHOD: Record<string, string> = { especes: 'Espèces', carte: 'Carte bancaire', virement: 'Virement', cheque: 'Chèque' };
const DEPOSIT_MODE: Record<string, string> = { carte: 'Empreinte de carte bancaire', especes: 'Espèces' };

export type ReceiptContext = {
  agencyId: string; rentalId: string; rentalNumero: string; customerName: string; vehicleLabel: string; plate: string;
  agencyName: string; details: (Partial<DocAgency> & { logoUrl?: string | null }) | null | undefined;
};

export type PaymentForReceipt = { id: string; montant: number; methode: string; datePaiement: string };
export type DepositForReceipt = { id: string; montantBloque: number; at: string; mode?: string | null };

/** Le client, la voiture et la location : mêmes lignes en tête des deux reçus. */
function head(c: ReceiptContext) {
  return [{ label: 'Location', value: c.rentalNumero }, { label: 'Client', value: c.customerName }, { label: 'Véhicule', value: `${displayCase(c.vehicleLabel)} · ${isolatePlate(c.plate)}` }];
}
function agencyOf(c: ReceiptContext): DocAgency {
  return { nom: c.details?.nom ?? c.agencyName, raisonSociale: c.details?.raisonSociale, adresse: c.details?.adresse, ville: c.details?.ville, telephone: c.details?.telephone, email: c.details?.email };
}

export function paymentReceiptDocument(c: ReceiptContext, p: PaymentForReceipt, receivedBy: string | null, logoDataUri?: string | null): DocInput {
  return {
    title: 'Reçu de paiement', reference: c.rentalNumero, dateLabel: dateTime(p.datePaiement), agency: agencyOf(c), logoDataUri,
    rows: [
      ...head(c),
      { label: 'Montant reçu', value: mad(p.montant), strong: true },
      { label: 'Mode de paiement', value: METHOD[p.methode] ?? p.methode },
      { label: 'Date et heure', value: dateTime(p.datePaiement) },
      ...(receivedBy ? [{ label: 'Reçu par', value: receivedBy }] : []),
    ],
    note: 'Ce reçu atteste le paiement ci-dessus au titre de la location indiquée. L’heure est celle du serveur.',
  };
}

export function depositReceiptDocument(c: ReceiptContext, d: DepositForReceipt, logoDataUri?: string | null): DocInput {
  return {
    title: 'Reçu de caution', reference: c.rentalNumero, dateLabel: dateTime(d.at), agency: agencyOf(c), logoDataUri,
    rows: [
      ...head(c),
      { label: 'Caution bloquée', value: mad(d.montantBloque), strong: true },
      ...(d.mode ? [{ label: 'Mode', value: DEPOSIT_MODE[d.mode] ?? d.mode }] : []),
      { label: 'Date et heure', value: dateTime(d.at) },
    ],
    note: 'La caution est restituée au retour du véhicule, déduction faite des éventuelles retenues validées avec le client.',
  };
}

/** Fabrique le PDF, le dépose et l'enregistre. Renvoie l'identifiant du document. */
function issue(c: ReceiptContext, kind: RentalDocumentKind, refId: string, label: string, build: (logo: string | null) => DocInput): Promise<string> {
  return withDocumentRetries(() => issueOnce(c, kind, refId, label, build), { rentalId: c.rentalId, kind: kind as 'receipt_payment' | 'receipt_deposit', refId });
}

async function issueOnce(c: ReceiptContext, kind: RentalDocumentKind, refId: string, label: string, build: (logo: string | null) => DocInput): Promise<string> {
  const logo = await loadImageForPdf(AGENCY_ASSETS_BUCKET, c.details?.logoUrl).catch(() => null);
  const { uri } = await Print.printToFileAsync({ html: buildDocumentHtml(build(logo)), base64: false, width: PRINT_SIZE.width, height: PRINT_SIZE.height }).catch(() => { throw new ShareError('pdf_generation_failed'); });
  return uploadRentalDocument({ agencyId: c.agencyId, rentalId: c.rentalId, kind, refId, localUri: uri, label }).catch(() => { throw new ShareError('pdf_upload_failed'); });
}

export const issuePaymentReceipt = (c: ReceiptContext, p: PaymentForReceipt, receivedBy: string | null) => issue(c, 'receipt_payment', p.id, 'recu-paiement', (logo) => paymentReceiptDocument(c, p, receivedBy, logo));
export const issueDepositReceipt = (c: ReceiptContext, d: DepositForReceipt) => issue(c, 'receipt_deposit', d.id, 'recu-caution', (logo) => depositReceiptDocument(c, d, logo));
