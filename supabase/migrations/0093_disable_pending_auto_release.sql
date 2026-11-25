-- M3ak — désactive la tâche planifiée « m3ak_pending_release » (migration 0088) : l'annulation automatique des réservations en attente
-- n'a pas été validée. La fonction `release_stale_pending_rentals` reste en place mais plus rien ne l'appelle.
-- Sans effet (et sans erreur) si pg_cron n'est pas installé ou si la tâche n'existe pas. Rejouable.
do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.unschedule(jobid) from cron.job where jobname = 'm3ak_pending_release';
  end if;
exception when others then
  raise notice 'pg_cron : tâche m3ak_pending_release non retirée (%) ; retirez-la à la main : select cron.unschedule(''m3ak_pending_release'')', sqlerrm;
end $$;
