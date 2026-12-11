import { clearFailure, withDocumentRetries } from '@/features/documents/retry';
import { AGENCY_ASSETS_BUCKET } from '@/features/agency/api';
import { ShareError } from '@/features/departure/share';
import { loadSignature } from '@/features/signatures/api';
import { loadImageForPdf } from '@/features/storage/api';

import { assertContractIsComplete, generateContractPdf } from './contract-pdf';
import type { Contract } from './types';

type Details = { nom?: string | null; raisonSociale?: string | null; adresse?: string | null; ville?: string | null; telephone?: string | null; email?: string | null; logoUrl?: string | null; stampPath?: string | null; stampConfig?: unknown } | null | undefined;

export type ContractPdfInput = {
  /** Contrat COMPLET (prix, caution, annexe des tarifs) : celui du mode client, ou d'une personne qui voit les montants. */
  contract: Contract;
  details: Details;
  agencyName: string;
  agencyCity?: string | null;
  signerName: string | null;
  template: Parameters<typeof generateContractPdf>[3];
  extras: Parameters<typeof generateContractPdf>[4];
  upload: (args: { agencyId: string; contractId: string; localUri: string }) => Promise<unknown>;
};

/**
 * Fabrique le PDF du contrat et le dépose. Refuse un contrat dont les montants sont masqués : un PDF sans prix ni annexe des tarifs
 * n'est jamais produit (le client doit les voir avant de signer).
 */
export async function buildAndUploadContractPdf(input: ContractPdfInput): Promise<void> {
  if (input.contract.pdfPath) return;
  // 3 essais automatiques ; sinon l'échec est signalé (carte « Document à refaire »), puis effacé dès que le PDF existe.
  await withDocumentRetries(() => buildOnce(input), { rentalId: input.contract.rentalId, kind: 'contract', refId: input.contract.id });
  await clearFailure('contract', input.contract.id).catch(() => undefined);
}

async function buildOnce(input: ContractPdfInput): Promise<void> {
  const { contract, details } = input;
  if (contract.amountsVisible === false) throw new ShareError('pdf_missing');
  const [client, agency, stampDataUri, logoDataUri] = await Promise.all([
    loadSignature(contract.clientSignaturePath), loadSignature(contract.agencySignaturePath),
    loadImageForPdf(AGENCY_ASSETS_BUCKET, details?.stampPath).catch(() => null), loadImageForPdf(AGENCY_ASSETS_BUCKET, details?.logoUrl).catch(() => null),
  ]);
  const info = { nom: details?.nom ?? input.agencyName, raisonSociale: details?.raisonSociale, adresse: details?.adresse, ville: details?.ville ?? input.agencyCity, telephone: details?.telephone, email: details?.email };
  // Le logo est obligatoire sur le contrat : on dit CLAIREMENT ce qui manque.
  if (!details?.logoUrl) throw new ShareError('logo_missing');
  if (!logoDataUri) throw new ShareError('logo_load');
  if (assertContractIsComplete(contract, info.nom).length > 0) throw new ShareError('contract_incomplete');
  const signatures = { client, agency, stampDataUri, stampConfig: (details?.stampConfig ?? null) as never, logoDataUri, agencySignerName: input.signerName };
  const localUri = await generateContractPdf(contract, info, signatures, input.template, input.extras).catch(() => { throw new ShareError('pdf_generation_failed'); });
  await input.upload({ agencyId: contract.agencyId, contractId: contract.id, localUri }).catch(() => { throw new ShareError('pdf_upload_failed'); });
}
