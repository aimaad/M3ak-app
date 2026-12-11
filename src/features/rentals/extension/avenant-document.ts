import { AGENCY_ASSETS_BUCKET } from '@/features/agency/api';
import type { DocInput } from '@/features/documents/doc-html';
import { buildDocumentHtml } from '@/features/documents/doc-html';
import { ShareError } from '@/features/departure/share';
import { loadSignature } from '@/features/signatures/api';
import type { HandwrittenSignature } from '@/features/signatures/signature';
import { loadImageForPdf } from '@/features/storage/api';
import { displayCase } from '@/features/vehicles/detail/names';
import { isolatePlate } from '@/features/vehicles/plate-bidi';
import * as Print from 'expo-print';

import { PRINT_SIZE } from '@/features/contracts/template-render';

import { withDocumentRetries } from '@/features/documents/retry';
import { fetchAvenantForDocument, uploadRentalDocument } from './api';
import type { Avenant } from './model';

const TZ = 'Africa/Casablanca';
/** Document partagé avec le client : toujours à l'heure du Maroc, et c'est écrit. */
const dateTime = (iso: string) => `${new Date(iso).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: TZ })} à ${new Date(iso).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit', timeZone: TZ })} (heure du Maroc)`;
const mad = (n: number) => `${Math.round(n).toLocaleString('fr-FR').replace(/[  ]/g, ' ')} MAD`;

export type AvenantDocumentInput = {
  avenant: Avenant; rentalNumero: string; customerName: string; vehicleLabel: string; plate: string; agency: DocInput['agency']; logoDataUri?: string | null;
  clientSignature?: HandwrittenSignature | null; employeeFirstName?: string | null;
};

/** Contenu de l'avenant (français, comme le contrat). Le prix vient du serveur ; le texte dit si la signature est faite ou à faire au retour. */
export function avenantDocument(i: AvenantDocumentInput): DocInput {
  const a = i.avenant;
  const signed = a.status !== 'accord_distance';
  const rows = [
    { label: 'Location', value: i.rentalNumero },
    { label: 'Client', value: i.customerName },
    { label: 'Véhicule', value: `${displayCase(i.vehicleLabel)} · ${isolatePlate(i.plate)}` },
    { label: 'Ancien retour prévu', value: dateTime(a.oldEnd) },
    { label: 'Nouveau retour prévu', value: dateTime(a.newEnd), strong: true },
    { label: 'Durée en plus', value: a.extraDays === 1 ? '1 jour' : `${a.extraDays} jours` },
    ...(a.amount !== null ? [{ label: 'À payer en plus', value: mad(a.amount), strong: true }] : []),
    { label: 'Paiement', value: a.pay === 'maintenant' ? 'Encaissé à la prolongation' : 'À régler au retour' },
    { label: 'Accord', value: signed ? `Signé par le client le ${dateTime(a.signedAt ?? a.agreedAt)}` : `Accord du client donné à distance le ${dateTime(a.agreedAt)}${i.employeeFirstName ? `, enregistré par ${i.employeeFirstName}` : ''} — signature au retour` },
  ];
  return {
    title: `Avenant n°${a.numero} au contrat de location`,
    reference: i.rentalNumero,
    dateLabel: dateTime(a.agreedAt),
    agency: i.agency, logoDataUri: i.logoDataUri, rows,
    note: 'Toutes les autres conditions du contrat de location restent inchangées. La caution ne change pas.',
    signatures: [{ label: 'Le client', caption: i.customerName, signature: i.clientSignature ?? null }, { label: 'L\'agence', caption: i.agency.nom, signature: null }],
  };
}

type Details = { nom?: string | null; raisonSociale?: string | null; adresse?: string | null; ville?: string | null; telephone?: string | null; email?: string | null; logoUrl?: string | null } | null | undefined;

/** Fabrique le PDF de l'avenant (prix inclus, relu une fois au serveur) et le dépose ; renvoie l'identifiant du document. */
export async function buildAndUploadAvenantPdf(args: { avenantId: string; agencyId: string; rentalId: string; rentalNumero: string; customerName: string; vehicleLabel: string; plate: string; agencyName: string; details: Details; employeeFirstName?: string | null; supersede?: boolean }): Promise<string> {
  return withDocumentRetries(() => buildOnce(args), { rentalId: args.rentalId, kind: 'avenant', refId: args.avenantId });
}

async function buildOnce(args: Parameters<typeof buildAndUploadAvenantPdf>[0]): Promise<string> {
  const avenant = await fetchAvenantForDocument(args.avenantId).catch(() => { throw new ShareError('pdf_missing'); });
  const [signature, logoDataUri] = await Promise.all([loadSignature(avenant.clientSignaturePath), loadImageForPdf(AGENCY_ASSETS_BUCKET, args.details?.logoUrl).catch(() => null)]);
  const agency = { nom: args.details?.nom ?? args.agencyName, raisonSociale: args.details?.raisonSociale, adresse: args.details?.adresse, ville: args.details?.ville, telephone: args.details?.telephone, email: args.details?.email };
  const html = buildDocumentHtml(avenantDocument({ avenant, rentalNumero: args.rentalNumero, customerName: args.customerName, vehicleLabel: args.vehicleLabel, plate: args.plate, agency, logoDataUri, clientSignature: signature, employeeFirstName: args.employeeFirstName }));
  const { uri } = await Print.printToFileAsync({ html, base64: false, width: PRINT_SIZE.width, height: PRINT_SIZE.height }).catch(() => { throw new ShareError('pdf_generation_failed'); });
  return uploadRentalDocument({ agencyId: args.agencyId, rentalId: args.rentalId, kind: 'avenant', refId: args.avenantId, localUri: uri, label: args.supersede ? `avenant-${avenant.numero}-signe` : `avenant-${avenant.numero}`, supersede: args.supersede }).catch(() => { throw new ShareError('pdf_upload_failed'); });
}
