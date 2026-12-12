import * as Print from 'expo-print';

import { AGENCY_ASSETS_BUCKET } from '@/features/agency/api';
import { PRINT_SIZE } from '@/features/contracts/template-render';
import { ShareError } from '@/features/departure/share';
import { buildDocumentHtml } from '@/features/documents/doc-html';
import { uploadRentalDocument } from '@/features/rentals/extension/api';
import { loadImageForPdf } from '@/features/storage/api';
import { displayCase } from '@/features/vehicles/detail/names';
import { isolatePlate } from '@/features/vehicles/plate-bidi';
import { getSupabase } from '@/lib/supabase';

import { cancelNonReturnFile, issueNonReturnFile } from './api';
import { coverDocument } from './file-cover';
import type { HistoryItem } from './model';
import type { NoticeContext } from './notice-pdf';

export type NonReturnZip = { url: string; fileName: string; files: number; missing: number };

/** Dossier de non-restitution : le serveur numérote, l'app fabrique la page de garde + historique, puis le serveur assemble le ZIP des originaux. */
export async function issueNonReturnZip(c: NoticeContext, history: HistoryItem[]): Promise<NonReturnZip> {
  const { facts, overview } = await issueNonReturnFile(c.rentalId);
  // Échec avant le dépôt de la page de garde : on libère le numéro réservé, rien ne reste.
  try {
    if (!overview.amounts) throw new ShareError('file_not_allowed');
    const logo = await loadImageForPdf(AGENCY_ASSETS_BUCKET, c.details?.logoUrl).catch(() => null);
    const doc = coverDocument({
      numero: facts.numero, issuedAt: facts.issuedAt, logoDataUri: logo,
      agency: { nom: c.details?.nom ?? c.agencyName, raisonSociale: c.details?.raisonSociale, adresse: c.details?.adresse, ville: c.details?.ville, telephone: c.details?.telephone, email: c.details?.email },
      customerName: c.customerName, rentalNumero: c.rentalNumero, vehicleLabel: displayCase(c.vehicleLabel), plate: isolatePlate(c.plate),
      dueAt: overview.dueAt, daysLate: overview.daysStarted, mode: overview.mode, amounts: overview.amounts, history,
    });
    const { uri } = await Print.printToFileAsync({ html: buildDocumentHtml(doc), base64: false, width: PRINT_SIZE.width, height: PRINT_SIZE.height }).catch(() => { throw new ShareError('pdf_generation_failed'); });
    await uploadRentalDocument({ agencyId: c.agencyId, rentalId: c.rentalId, kind: 'file_cover', refId: facts.fileId, localUri: uri, label: 'dossier-page-de-garde' }).catch(() => { throw new ShareError('pdf_upload_failed'); });
  } catch (cause) {
    await cancelNonReturnFile(facts.fileId).catch(() => undefined);
    throw cause;
  }

  const { data, error } = await getSupabase().functions.invoke('export-non-return-file', { body: { rentalId: c.rentalId, fileId: facts.fileId } });
  const d = data as { ok?: boolean; error?: string; url?: string; fileName?: string; files?: number; missing?: number } | null;
  if (error || !d || d.ok !== true || !d.url) {
    const status = (error as { context?: { status?: number } } | null)?.context?.status;
    throw new ShareError(d?.error ?? (status === 404 ? 'function_not_deployed' : 'export_failed'));
  }
  return { url: d.url, fileName: d.fileName ?? 'dossier-non-restitution.zip', files: d.files ?? 0, missing: d.missing ?? 0 };
}
