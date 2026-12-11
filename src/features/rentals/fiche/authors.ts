import { useQuery } from '@tanstack/react-query';

import { getSupabase } from '@/lib/supabase';

import type { HistoryAuthor } from './model';

/** Auteurs (prénoms) des événements d'une location, lus au serveur. Échec = pas d'auteurs, l'historique reste affiché. */
export async function fetchHistoryAuthors(rentalId: string): Promise<HistoryAuthor[]> {
  const { data, error } = await getSupabase().rpc('rental_history_authors', { p_rental_id: rentalId });
  if (error) return [];
  return ((data ?? []) as { action: string; at: string; first_name: string | null }[]).map((r) => ({ action: r.action, at: r.at, firstName: r.first_name }));
}

export function useHistoryAuthors(rentalId: string | undefined) {
  return useQuery({ queryKey: ['rentals', 'history-authors', rentalId], queryFn: () => fetchHistoryAuthors(rentalId as string), enabled: Boolean(rentalId) });
}
