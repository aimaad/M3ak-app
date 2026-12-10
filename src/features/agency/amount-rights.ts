import { useQuery } from '@tanstack/react-query';

import { useMyAgency } from '@/features/agency/hooks';
import { getSupabase } from '@/lib/supabase';

export type AmountRights = { canSee: boolean; canEdit: boolean; ready: boolean };

/**
 * Droits sur les montants pour l'utilisateur connecté, calculés par le SERVEUR (can_see_amounts / can_edit_amounts).
 * L'écran s'en sert seulement pour décider quoi afficher : le serveur refuse de toute façon ce qui n'est pas permis.
 * Tant que la réponse n'est pas arrivée, rien n'est montré (canSee / canEdit à false).
 */
export function useAmountRights(): AmountRights {
  const agencyId = useMyAgency().data?.agencyId ?? null;
  const query = useQuery({
    queryKey: ['amount-rights', agencyId],
    enabled: !!agencyId,
    staleTime: 60_000,
    queryFn: async () => {
      const supabase = getSupabase();
      const [see, edit] = await Promise.all([
        supabase.rpc('can_see_amounts', { p_agency_id: agencyId }),
        supabase.rpc('can_edit_amounts', { p_agency_id: agencyId }),
      ]);
      if (see.error) throw see.error;
      if (edit.error) throw edit.error;
      return { canSee: see.data === true, canEdit: edit.data === true };
    },
  });
  return { canSee: query.data?.canSee ?? false, canEdit: query.data?.canEdit ?? false, ready: query.isSuccess };
}
