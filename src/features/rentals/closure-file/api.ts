import { getSupabase } from '@/lib/supabase';

import { parseClosureState, type ClosureState, type DueMethod, type RefundMethod } from './model';

export async function getClosureState(rentalId: string): Promise<ClosureState> {
  const { data, error } = await getSupabase().rpc('rental_closure_state', { p_rental_id: rentalId });
  if (error) throw error;
  return parseClosureState(data);
}

export async function confirmDepositRefund(rentalId: string, method: RefundMethod): Promise<void> {
  const { error } = await getSupabase().rpc('confirm_deposit_refund', { p_rental_id: rentalId, p_method: method });
  if (error) throw error;
}

export async function confirmDueCollected(rentalId: string, method: DueMethod): Promise<void> {
  const { error } = await getSupabase().rpc('confirm_due_collected', { p_rental_id: rentalId, p_method: method });
  if (error) throw error;
}

export async function closeRentalFile(rentalId: string): Promise<void> {
  const { error } = await getSupabase().rpc('close_rental_file', { p_rental_id: rentalId });
  if (error) throw error;
}
