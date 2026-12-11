import { useAgencyDetails, useAgencyMembers, useMyAgency } from '@/features/agency/hooks';
import { createContractLink, type ContractLink } from '@/features/departure/share';
import { usePaymentsForRental } from '@/features/payments/hooks';
import { useRental } from '@/features/rentals/hooks';

import { useContractForRental, useUploadContractPdf } from './hooks';
import { buildAndUploadContractPdf } from './pdf-flow';
import { useContractTemplate } from './template-hooks';

/**
 * Envoi du contrat au client : s'assure que le PDF existe (normalement fabriqué à la signature), puis crée un lien sécurisé de 48 heures.
 * Utilisé par l'écran Documents (« Nouveau lien du contrat ») et par l'écran « Bonne route ».
 */
export function useContractSharing(rentalId: string | undefined) {
  const agencyQuery = useMyAgency();
  const agencyId = agencyQuery.data?.agencyId;
  const { data: rental } = useRental(rentalId);
  const contract = useContractForRental(rentalId).data ?? null;
  const details = useAgencyDetails(agencyId);
  const template = useContractTemplate(agencyId);
  const members = useAgencyMembers(agencyId);
  const payments = usePaymentsForRental(rentalId);
  const uploadPdf = useUploadContractPdf();

  async function createLink(): Promise<ContractLink> {
    if (!contract || !agencyQuery.data) throw new Error('not_ready');
    const signer = members.data?.find((member) => member.userId === contract.signedBy);
    await buildAndUploadContractPdf({
      contract, details: details.data, agencyName: agencyQuery.data.agencyName, agencyCity: agencyQuery.data.agencyCity, signerName: signer?.nomComplet ?? null,
      template: template.data?.template, extras: { payments: payments.data, kmDepart: rental?.kmDepart, kmRetour: rental?.kmRetour, carburantDepart: rental?.carburantDepart },
      upload: (args) => uploadPdf.mutateAsync(args),
    });
    return createContractLink(contract.id);
  }

  return { contract, createLink, ready: !!contract && !!agencyQuery.data };
}
