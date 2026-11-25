-- M3ak — une réservation « en attente de confirmation » oubliée libère la voiture toute seule.
--
-- Une réservation en attente BLOQUE la voiture (règle 0056). Si on l'abandonne juste après l'avoir créée, la voiture reste bloquée.
--  * à 20 h d'attente : une notification « va être annulée » (une seule fois par réservation) ;
--  * à 24 h d'attente : la réservation passe à « annulée » (la voiture redevient libre ; la trace d'activité et la notification
--    « location annulée » existantes se déclenchent comme pour une annulation manuelle, auteur « Système »).
-- Jamais annulée toute seule : une réservation confirmée, ou dont un acompte est déjà encaissé.
-- Les délais sont des constantes de cette fonction (20 h / 24 h) ; un réglage par agence viendra plus tard.

create or replace function public.release_stale_pending_rentals(p_now timestamptz default now())
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  c_warn constant interval := interval '20 hours';
  c_release constant interval := interval '24 hours';
  r record;
begin
  for r in
    select rt.id, rt.agency_id, rt.branch_depart_id, v.branch_id as vehicle_branch
    from public.rentals rt join public.vehicles v on v.id = rt.vehicle_id
    where rt.statut::text = 'en_attente_confirmation' and coalesce(rt.acompte_paye, 0) = 0
      and rt.created_at <= p_now - c_warn and rt.created_at > p_now - c_release
  loop
    perform public.notify_agency(r.agency_id, 'pending_expiring', 'reminder', 'warning',
      public.notification_rental_context(r.id),
      array[r.branch_depart_id, r.vehicle_branch], 'all', 'rental', r.id,
      'pending_expiring:' || r.id);
  end loop;

  update public.rentals
     set statut = 'annulee'
   where statut::text = 'en_attente_confirmation' and coalesce(acompte_paye, 0) = 0
     and created_at <= p_now - c_release;
end;
$$;

revoke all on function public.release_stale_pending_rentals(timestamptz) from public, anon, authenticated;

-- Planification toutes les heures si pg_cron est disponible (même principe que les autres rappels).
do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    begin
      create extension if not exists pg_cron;
      perform cron.unschedule('m3ak_pending_release') from cron.job where jobname = 'm3ak_pending_release';
      perform cron.schedule('m3ak_pending_release', '20 * * * *', 'select public.release_stale_pending_rentals()');
    exception when others then
      raise notice 'pg_cron non activé (%) : activez l''extension puis rejouez cette migration', sqlerrm;
    end;
  else
    raise notice 'pg_cron indisponible : les réservations en attente ne seront pas libérées automatiquement';
  end if;
end;
$$;
