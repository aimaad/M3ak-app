// M3ak — agence de l'appel et abonnement, pour les fonctions serveur qui utilisent la clé Gemini de l'entreprise.
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.45.4';

import { pickMembership } from './membership-pick.ts';

type Client = ReturnType<typeof createClient>;

export type Resolved = { agencyId: string; role: string } | { error: 'not_authenticated' | 'agency_required' | 'access_expired'; status: number };

/** L'abonnement de l'agence est-il actif ? (fonction base réservée au serveur) */
export async function agencyActive(admin: Client, agencyId: string): Promise<boolean> {
  const { data, error } = await admin.rpc('agency_has_access', { p_agency_id: agencyId });
  return !error && data === true;
}

/**
 * L'agence concernée par l'appel : en-tête `x-agency-id` envoyé par l'app, vérifié contre les appartenances RÉELLES de l'utilisateur (RLS) ;
 * puis l'abonnement de cette agence doit être actif (sinon `access_expired`, que l'app affiche clairement).
 */
export async function resolveAgency(request: Request, supabase: Client, admin: Client, userId: string): Promise<Resolved> {
  const { data } = await supabase.from('agency_members').select('agency_id, role').eq('user_id', userId).limit(50);
  const picked = pickMembership((data ?? []) as { agency_id: string; role: string }[], request.headers.get('x-agency-id'));
  if (!picked.ok) return picked.error === 'agency_required' ? { error: 'agency_required', status: 400 } : { error: 'not_authenticated', status: 401 };
  if (!(await agencyActive(admin, picked.membership.agency_id))) return { error: 'access_expired', status: 200 };
  return { agencyId: picked.membership.agency_id, role: picked.membership.role };
}
