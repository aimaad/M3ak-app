import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { getDepositReceived, loadDepartInspection, loadRetourInspection, setDepositReceived, setDocumentExpiry, signInspection, skipInspection, vehicleInspectionStats } from './api';
import type { SkipReason } from './flow';

const inspectionKey = (rentalId: string) => ['depart-inspection', rentalId] as const;

export function useDepartInspection(rentalId: string | undefined) {
  return useQuery({ queryKey: inspectionKey(rentalId ?? ''), queryFn: () => loadDepartInspection(rentalId as string), enabled: !!rentalId });
}

export function useVehicleInspectionStats(vehicleId: string | undefined) {
  return useQuery({ queryKey: ['vehicle-inspection-stats', vehicleId], queryFn: () => vehicleInspectionStats(vehicleId as string), enabled: !!vehicleId });
}

export function useSkipInspection(rentalId: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (input: { reason: SkipReason; text: string }) => skipInspection(rentalId, input.reason, input.text),
    onSuccess: () => client.invalidateQueries({ queryKey: inspectionKey(rentalId) }),
  });
}

export function useSignInspection(rentalId: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (input: { inspectionId: string; path: string; sha256: string }) => signInspection(input.inspectionId, input.path, input.sha256),
    onSuccess: () => client.invalidateQueries({ queryKey: inspectionKey(rentalId) }),
  });
}

export function useDepositReceived(rentalId: string | undefined) {
  return useQuery({ queryKey: ['deposit-received', rentalId], queryFn: () => getDepositReceived(rentalId as string), enabled: !!rentalId });
}

export function useSetDepositReceived(rentalId: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (received: boolean) => setDepositReceived(rentalId, received),
    onSuccess: () => client.invalidateQueries({ queryKey: ['deposit-received', rentalId] }),
  });
}

export function useSetDocumentExpiry(rentalId: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (input: { documentId: string; isoDate: string }) => setDocumentExpiry(input.documentId, input.isoDate),
    onSuccess: () => client.invalidateQueries({ queryKey: ['departure-check', rentalId] }),
  });
}

const retourKey = (rentalId: string) => ['retour-inspection', rentalId] as const;

export function useRetourInspection(rentalId: string | undefined) {
  return useQuery({ queryKey: retourKey(rentalId ?? ''), queryFn: () => loadRetourInspection(rentalId as string), enabled: !!rentalId });
}

export function useSkipReturnInspection(rentalId: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (input: { reason: SkipReason; text: string }) => skipInspection(rentalId, input.reason, input.text, 'retour'),
    onSuccess: () => client.invalidateQueries({ queryKey: retourKey(rentalId) }),
  });
}
