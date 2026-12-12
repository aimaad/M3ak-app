import { getSupabase } from '@/lib/supabase';

import { parseOverview, type CallResult, type LateOverview } from './model';

/** Tout ce que la fiche « en retard » affiche, calculé par le serveur (frais, réservations bloquées, client, relances). Montants masqués sans le droit. */
export async function fetchLateOverview(rentalId: string): Promise<LateOverview> {
  const { data, error } = await getSupabase().rpc('rental_late_overview', { p_rental_id: rentalId });
  if (error) throw error;
  return parseOverview(data);
}

/** « Résultat de l'appel ? » : écrit dans le journal par le serveur (auteur et heure du serveur). */
export async function noteCallResult(rentalId: string, result: Exclude<CallResult, null>): Promise<void> {
  const { error } = await getSupabase().rpc('note_call_result', { p_rental_id: rentalId, p_result: result });
  if (error) throw error;
}

/** Message de relance envoyé : noté dans l'historique. */
export async function noteLateMessage(rentalId: string): Promise<void> {
  const { error } = await getSupabase().rpc('note_late_message', { p_rental_id: rentalId });
  if (error) throw error;
}

/** Bloquer ou débloquer un client (propriétaire et responsable ; le serveur refuse les autres). */
export async function setCustomerBlocked(customerId: string, blocked: boolean, rentalId: string): Promise<void> {
  const { error } = await getSupabase().rpc('set_customer_blocked', { p_customer_id: customerId, p_blocked: blocked, p_rental_id: rentalId });
  if (error) throw error;
}
