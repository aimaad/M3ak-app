import { getSupabase } from '@/lib/supabase';

import { EMPTY_COUNTS, PAGE_SIZE, rowFromRpc, type ListFilter, type TicketCounts, type TicketFilter, type TicketRow } from './model';

/** Période choisie (ISO) : même règle de chevauchement côté serveur que les chiffres de l'accueil. */
export type DateQuery = { dateFrom: string | null; dateTo: string | null };

/** Tous les compteurs (filtres + compteurs du haut) en UNE requête serveur, sur la période choisie. */
export async function fetchTicketCounts(dates?: DateQuery): Promise<TicketCounts> {
  const { data, error } = await getSupabase().rpc('rentals_filter_counts', { p_date_from: dates?.dateFrom ?? null, p_date_to: dates?.dateTo ?? null });
  if (error) throw error;
  const row = (Array.isArray(data) ? data[0] : data) as Record<string, unknown> | null;
  if (!row) return EMPTY_COUNTS;
  const out = { ...EMPTY_COUNTS };
  (Object.keys(out) as TicketFilter[]).forEach((k) => { out[k] = Number(row[k] ?? 0); });
  return out;
}

export type TicketPage = { rows: TicketRow[]; total: number };

/** Une page de billets (10 par page par défaut ; 4 pour une pile fermée) et le total du filtre, calculés par le serveur. */
export async function fetchTicketPage(filter: ListFilter, page: number, range?: { from: string | null; to: string | null }, per: number = PAGE_SIZE, search?: string, dates?: DateQuery): Promise<TicketPage> {
  const { data, error } = await getSupabase().rpc('list_rentals_page', { p_filter: filter, p_page: page, p_per: per, p_from: range?.from ?? null, p_to: range?.to ?? null, p_search: search?.trim() ? search.trim() : null, p_date_from: dates?.dateFrom ?? null, p_date_to: dates?.dateTo ?? null });
  if (error) throw error;
  const rows = ((data ?? []) as Record<string, unknown>[]);
  return { rows: rows.map(rowFromRpc), total: rows.length ? Number(rows[0].total_count ?? rows.length) : 0 };
}

/** « Appeler et relancer » : note l'appel dans l'historique de la location (auteur et heure du serveur). */
export async function noteReminderCall(rentalId: string): Promise<void> {
  const { error } = await getSupabase().rpc('note_reminder_call', { p_rental_id: rentalId });
  if (error) throw error;
}
