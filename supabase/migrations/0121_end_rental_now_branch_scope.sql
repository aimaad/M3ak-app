-- M3ak — audit de sécurité : `end_rental_now` (0120) vérifiait seulement « membre de l'agence ». Un employé rattaché à UNE filiale pouvait donc raccourcir (et donc
-- baisser le prix de) une location d'une AUTRE filiale, alors que toutes les politiques de lecture et d'écriture des locations respectent la filiale.
-- Correction : même droit que partout ailleurs, `can_access_rental` (membre de l'agence, abonnement actif, et filiale de la voiture ou du départ / retour).

create or replace function public.end_rental_now(p_rental_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_rental record;
begin
  select id, agency_id, statut, date_debut_prevue, date_fin_prevue into v_rental from public.rentals where id = p_rental_id;
  -- Même réponse pour « n'existe pas » et « pas accessible » : on ne révèle rien sur les locations des autres.
  if v_rental is null or not public.can_access_rental(p_rental_id) then
    raise exception 'rental_not_found';
  end if;
  if v_rental.statut::text <> 'en_cours' then
    raise exception 'rental_not_in_progress';
  end if;
  if now() >= v_rental.date_fin_prevue then
    raise exception 'rental_not_early';
  end if;
  if now() <= v_rental.date_debut_prevue then
    raise exception 'rental_not_started';
  end if;
  perform set_config('m3ak.system', '1', true);
  update public.rentals set date_fin_prevue = now() where id = p_rental_id;
  perform set_config('m3ak.system', '', true);
end;
$$;

revoke all on function public.end_rental_now(uuid) from public, anon;
grant execute on function public.end_rental_now(uuid) to authenticated;
