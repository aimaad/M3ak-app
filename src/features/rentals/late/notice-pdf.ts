import * as Print from 'expo-print';

import { AGENCY_ASSETS_BUCKET } from '@/features/agency/api';
import { PRINT_SIZE } from '@/features/contracts/template-render';
import { ShareError } from '@/features/departure/share';
import { buildDocumentHtml, type DocAgency } from '@/features/documents/doc-html';
import { createDocumentLink, uploadRentalDocument } from '@/features/rentals/extension/api';
import { loadImageForPdf } from '@/features/storage/api';
import { displayCase } from '@/features/vehicles/detail/names';
import { isolatePlate } from '@/features/vehicles/plate-bidi';

import { cancelLateNotice, issueLateNotice, logLateNotice } from './api';
import { noticeDocument } from './notice';

export type NoticeContext = {
  agencyId: string; rentalId: string; rentalNumero: string; customerName: string; vehicleLabel: string; plate: string;
  agencyName: string; contractSignedAt: string | null; details: (Partial<DocAgency> & { logoUrl?: string | null }) | null | undefined;
};

/** Prépare la mise en demeure : le serveur numérote et donne les faits, l'app fabrique le PDF, le dépose (scellé à la première ouverture) et renvoie un lien d'ouverture. */
/** Le PDF est enregistré et noté dans le journal AVANT d'essayer de l'ouvrir : si le lien échoue, la mise en demeure existe quand même (page Documents). */
export async function issueNoticePdf(c: NoticeContext): Promise<{ numero: string; link: () => Promise<string> }> {
  const { facts, overview } = await issueLateNotice(c.rentalId);
  // Si une étape échoue avant que le PDF soit enregistré, rien ne doit rester : on libère le numéro réservé.
  let documentId = '';
  try {
    if (!overview.amounts) throw new ShareError('notice_not_allowed');
    const logo = await loadImageForPdf(AGENCY_ASSETS_BUCKET, c.details?.logoUrl).catch(() => null);
    const doc = noticeDocument({
      ...facts, logoDataUri: logo,
      agency: { nom: c.details?.nom ?? c.agencyName, raisonSociale: c.details?.raisonSociale, adresse: c.details?.adresse, ville: c.details?.ville, telephone: c.details?.telephone, email: c.details?.email },
      customerName: c.customerName, rentalNumero: c.rentalNumero, vehicleLabel: displayCase(c.vehicleLabel), plate: isolatePlate(c.plate),
      dueAt: overview.dueAt, daysLate: overview.daysStarted, mode: overview.mode, amounts: overview.amounts, contractSignedAt: c.contractSignedAt,
    });
    const { uri } = await Print.printToFileAsync({ html: buildDocumentHtml(doc), base64: false, width: PRINT_SIZE.width, height: PRINT_SIZE.height }).catch(() => { throw new ShareError('pdf_generation_failed'); });
    documentId = await uploadRentalDocument({ agencyId: c.agencyId, rentalId: c.rentalId, kind: 'notice', refId: facts.noticeId, localUri: uri, label: 'mise-en-demeure' }).catch(() => { throw new ShareError('pdf_upload_failed'); });
  } catch (cause) {
    await cancelLateNotice(facts.noticeId).catch(() => undefined);
    throw cause;
  }
  await logLateNotice(c.rentalId, facts.noticeId);
  return { numero: facts.numero, link: async () => (await createDocumentLink(documentId)).url };
}
