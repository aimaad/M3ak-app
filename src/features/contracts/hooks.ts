import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { saveContractSignatures } from '@/features/signatures/api';
import type { HandwrittenSignature } from '@/features/signatures/signature';

import {
  cancelContract,
  createContract,
  replaceContract,
  getContract,
  getContractForSigning,
  getContractForRental,
  listContracts,
  markReadyToSign,
  advanceRentalStartToToday,
  keepRentalPrice,
  listPriceReviews,
  recalculateRentalPrice,
  recordDeparture,
  recordReturn,
  signContract,
  uploadContractPdf,
} from './api';
import type { ContractCreateInput, DepartContractInput, RetourContractInput } from './types';

const contractsKey = ['contracts'] as const;
const contractKey = (id: string) => ['contracts', id] as const;
const contractForRentalKey = (rentalId: string) => ['contracts', 'rental', rentalId] as const;

export function useContracts() {
  return useQuery({ queryKey: contractsKey, queryFn: listContracts });
}

/**
 * `signing` : écran où le CLIENT lit et signe (mode client) : tant que le contrat n'est pas signé, on prend la version COMPLÈTE
 * (prix, caution, annexe des tarifs), même pour un employé qui ne voit pas les montants. Partout ailleurs : la version masquée.
 */
export function useContract(id: string | undefined, options?: { signing?: boolean }) {
  const signing = options?.signing === true;
  return useQuery({
    queryKey: signing ? [...contractKey(id ?? ''), 'signing'] : contractKey(id ?? ''),
    queryFn: async () => {
      const contract = await getContract(id as string);
      if (signing && contract && contract.amountsVisible === false && (contract.statut === 'preparation' || contract.statut === 'pret_a_signer')) return getContractForSigning(contract.id);
      return contract;
    },
    enabled: !!id,
  });
}

export function useContractForRental(rentalId: string | undefined) {
  return useQuery({
    queryKey: contractForRentalKey(rentalId ?? ''),
    queryFn: () => getContractForRental(rentalId as string),
    enabled: !!rentalId,
  });
}

function useInvalidateContracts() {
  const queryClient = useQueryClient();
  return (contract: { id: string; rentalId: string }) => {
    queryClient.invalidateQueries({ queryKey: contractsKey });
    queryClient.invalidateQueries({ queryKey: contractKey(contract.id) });
    queryClient.invalidateQueries({ queryKey: contractForRentalKey(contract.rentalId) });
  };
}

export function useCreateContract() {
  const invalidate = useInvalidateContracts();

  return useMutation({
    mutationFn: ({
      agencyId,
      input,
      snapshot,
    }: {
      agencyId: string;
      input: ContractCreateInput;
      snapshot: Parameters<typeof createContract>[2];
    }) => createContract(agencyId, input, snapshot),
    onSuccess: (contract) => invalidate(contract),
  });
}

export function useReplaceContract() {
  const invalidate = useInvalidateContracts();

  return useMutation({
    mutationFn: ({
      oldContractId,
      agencyId,
      input,
      snapshot,
    }: {
      oldContractId: string;
      agencyId: string;
      input: ContractCreateInput;
      snapshot: Parameters<typeof createContract>[2];
    }) => replaceContract(oldContractId, agencyId, input, snapshot),
    onSuccess: (contract) => invalidate(contract),
  });
}

export function useMarkReadyToSign() {
  const invalidate = useInvalidateContracts();
  return useMutation({
    mutationFn: (id: string) => markReadyToSign(id),
    onSuccess: (contract) => invalidate(contract),
  });
}

export function useSignContract() {
  const invalidate = useInvalidateContracts();
  return useMutation({
    mutationFn: async ({
      contract,
      clientSignature,
      agencySignature,
      terms,
    }: {
      contract: { id: string; agencyId: string };
      clientSignature: HandwrittenSignature;
      agencySignature: HandwrittenSignature | null;
      /** Modèle de contrat de l'agence au moment de la signature (figé sur le contrat). */
      terms: unknown | null;
    }) => {
      const paths = await saveContractSignatures(contract.agencyId, contract.id, clientSignature, agencySignature);
      return signContract(contract.id, paths, terms);
    },
    onSuccess: (contract) => invalidate(contract),
  });
}

export function useCancelContract() {
  const invalidate = useInvalidateContracts();
  return useMutation({
    mutationFn: (id: string) => cancelContract(id),
    onSuccess: (contract) => invalidate(contract),
  });
}

export function useRecordDeparture() {
  const invalidate = useInvalidateContracts();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({
      rentalId,
      contractId,
      kmDepart,
      carburantDepart,
      input,
    }: {
      rentalId: string;
      contractId: string;
      kmDepart: number;
      carburantDepart: number | null;
      input: DepartContractInput;
    }) => recordDeparture(rentalId, contractId, kmDepart, carburantDepart, input),
    onSuccess: (_void, variables) => {
      invalidate({ id: variables.contractId, rentalId: variables.rentalId });
      queryClient.invalidateQueries({ queryKey: ['rentals'] });
      queryClient.invalidateQueries({ queryKey: ['rentals', variables.rentalId] });
      queryClient.invalidateQueries({ queryKey: ['vehicles'] });
    },
  });
}

export function useRecordReturn() {
  const invalidate = useInvalidateContracts();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({
      rentalId,
      contractId,
      kmRetour,
      carburantRetour,
      input,
    }: {
      rentalId: string;
      contractId: string;
      kmRetour: number;
      carburantRetour: number;
      input: RetourContractInput;
    }) => recordReturn(rentalId, contractId, kmRetour, carburantRetour, input),
    onSuccess: (_void, variables) => {
      invalidate({ id: variables.contractId, rentalId: variables.rentalId });
      queryClient.invalidateQueries({ queryKey: ['rentals'] });
      queryClient.invalidateQueries({ queryKey: ['rentals', variables.rentalId] });
      queryClient.invalidateQueries({ queryKey: ['vehicles'] });
    },
  });
}

export function useUploadContractPdf() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ agencyId, contractId, localUri }: { agencyId: string; contractId: string; localUri: string }) =>
      uploadContractPdf(agencyId, contractId, localUri),
    onSuccess: (_path, variables) => {
      queryClient.invalidateQueries({ queryKey: contractKey(variables.contractId) });
    },
  });
}

export function useAdvanceRentalStart() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (rentalId: string) => advanceRentalStartToToday(rentalId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['rentals'] });
      queryClient.invalidateQueries({ queryKey: ['contracts'] });
      queryClient.invalidateQueries({ queryKey: ['price-reviews'] });
      queryClient.invalidateQueries({ queryKey: ['departure-check'] });
    },
  });
}

export function usePriceDecision() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ rentalId, recalculate }: { rentalId: string; recalculate: boolean }) => (recalculate ? recalculateRentalPrice(rentalId) : keepRentalPrice(rentalId)),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['rentals'] });
      queryClient.invalidateQueries({ queryKey: ['price-reviews'] });
    },
  });
}

export function usePriceReviews() {
  return useQuery({ queryKey: ['price-reviews'], queryFn: listPriceReviews });
}
