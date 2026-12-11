import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { createDocumentLink, extendRental, fetchExtensionPreview, listAvenants, listRentalDocuments, signAvenantAtReturn } from './api';

export const avenantsKey = (rentalId: string) => ['rentals', rentalId, 'avenants'] as const;
export const documentsKey = (rentalId: string) => ['rentals', rentalId, 'documents'] as const;

export function useExtensionPreview(rentalId: string | undefined, newEndIso: string | null, forClient = false) {
  return useQuery({
    queryKey: ['rentals', rentalId, 'extension-preview', newEndIso, forClient],
    queryFn: () => fetchExtensionPreview(rentalId as string, newEndIso as string, forClient),
    enabled: Boolean(rentalId && newEndIso),
    retry: false,
  });
}

export function useAvenants(rentalId: string | undefined) {
  return useQuery({ queryKey: avenantsKey(rentalId ?? ''), queryFn: () => listAvenants(rentalId as string), enabled: Boolean(rentalId) });
}

export function useRentalDocuments(rentalId: string | undefined) {
  return useQuery({ queryKey: documentsKey(rentalId ?? ''), queryFn: () => listRentalDocuments(rentalId as string), enabled: Boolean(rentalId) });
}

function useRefresh() {
  const qc = useQueryClient();
  return (rentalId: string) => {
    void qc.invalidateQueries({ queryKey: ['rentals'] });
    void qc.invalidateQueries({ queryKey: avenantsKey(rentalId) });
    void qc.invalidateQueries({ queryKey: documentsKey(rentalId) });
    void qc.invalidateQueries({ queryKey: ['vehicles'] });
  };
}

export function useExtendRental() {
  const refresh = useRefresh();
  return useMutation({ mutationFn: extendRental, onSuccess: (_d, v) => refresh(v.rentalId) });
}

export function useSignAvenantAtReturn(rentalId: string) {
  const refresh = useRefresh();
  return useMutation({ mutationFn: ({ avenantId, signaturePath }: { avenantId: string; signaturePath: string }) => signAvenantAtReturn(avenantId, signaturePath), onSuccess: () => refresh(rentalId) });
}

export function useDocumentLink() {
  return useMutation({ mutationFn: (documentId: string) => createDocumentLink(documentId) });
}
