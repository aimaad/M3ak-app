import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { getSupabase } from '@/lib/supabase';

export const MIN_MOTIF_LENGTH = 3;

/** Seul le propriétaire annule un départ, pour une location en cours (le serveur vérifie tout : ici on ne fait que masquer le bouton). */
export function canCancelDeparture(role: string | null | undefined, statut: string): boolean {
  return role === 'owner' && statut === 'en_cours';
}

export function isMotifValid(motif: string): boolean {
  return motif.trim().length >= MIN_MOTIF_LENGTH;
}

const CODES = ['owner_only', 'rental_not_in_progress', 'motif_required', 'departure_cancel_has_payment', 'departure_cancel_has_return_inspection'];
/** Clé i18n du message pour une erreur du serveur. */
export function cancelDepartureErrorKey(error: unknown): string {
  const message = error instanceof Error ? error.message : typeof error === 'object' && error && 'message' in error ? String((error as { message: unknown }).message) : '';
  const code = CODES.find((c) => message.includes(c));
  return `locations.fiche.cancelDeparture.errors.${code ?? 'unknown'}`;
}

export type DepartureCancellation = { motif: string; cancelledAt: string };

async function fetchCancellation(rentalId: string): Promise<DepartureCancellation | null> {
  const { data, error } = await getSupabase().from('rental_departure_cancellations').select('motif, cancelled_at').eq('rental_id', rentalId).maybeSingle();
  if (error) throw error;
  const row = data as { motif: string; cancelled_at: string } | null;
  return row ? { motif: row.motif, cancelledAt: row.cancelled_at } : null;
}

export function useDepartureCancellation(rentalId: string | undefined) {
  return useQuery({ queryKey: ['rentals', rentalId, 'departure-cancellation'], queryFn: () => fetchCancellation(rentalId as string), enabled: !!rentalId });
}

export function useCancelDeparture(rentalId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (motif: string) => {
      const { error } = await getSupabase().rpc('cancel_departure_error', { p_rental_id: rentalId, p_motif: motif.trim() });
      if (error) throw error;
    },
    onSuccess: () => {
      for (const key of ['rentals', 'vehicles', 'payments', 'deposits', 'contracts']) void qc.invalidateQueries({ queryKey: [key] });
    },
  });
}
