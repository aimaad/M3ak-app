import { getSupabase } from '@/lib/supabase';

import { EMPTY_COUNTS, PAGE_SIZE, rowFromRpc, type ListFilter, type TicketCounts, type TicketFilter, type TicketRow } from './model';

/** Tous les compteurs (filtres + compteurs du haut) en UNE requête serveur. */
export async function fetchTicketCounts(): Promise<TicketCounts> {
  const { data, error } = await getSupabase().rpc('rentals_filter_counts');
  if (error) throw error;
  const row = (Array.isArray(data) ? data[0] : data) as Record<string, unknown> | null;
  if (!row) return EMPTY_COUNTS;
  const out = { ...EMPTY_COUNTS };
  (Object.keys(out) as TicketFilter[]).forEach((k) => { out[k] = Number(row[k] ?? 0); });
  return out;
}

export type TicketPage = { rows: TicketRow[]; total: number };

/** Une page de billets (10 par page) et le total du filtre, calculés par le serveur. */
export async function fetchTicketPage(filter: ListFilter, page: number, range?: { from: string | null; to: string | null }): Promise<TicketPage> {
  const { data, error } = await getSupabase().rpc('list_rentals_page', { p_filter: filter, p_page: page, p_per: PAGE_SIZE, p_from: range?.from ?? null, p_to: range?.to ?? null });
  if (error) throw error;
  const rows = ((data ?? []) as Record<string, unknown>[]);
  return { rows: rows.map(rowFromRpc), total: rows.length ? Number(rows[0].total_count ?? rows.length) : 0 };
}
