-- M3ak — « Équipe » de la fiche d'une location : qui a réservé, signé, validé le départ, remis les clés, encaissé — avec l'heure.
-- Réservé au propriétaire et aux responsables : le contrôle est fait ICI, côté serveur (un employé reçoit une liste vide, jamais les noms).
create or replace function public.rental_team(p_rental_id uuid)
returns table (action text, at timestamptz, first_name text)
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_agency uuid;
  v_numero text;
begin
  select agency_id, numero into v_agency, v_numero from public.rentals where id = p_rental_id;
  if v_agency is null or auth.uid() is null or not public.can_access_rental(p_rental_id) then return; end if;
  if coalesce(public.agency_role_of(v_agency)::text, '') not in ('owner', 'manager') then return; end if;
  return query
    select l.action, l.created_at, nullif(split_part(btrim(coalesce(l.actor_name, '')), ' ', 1), '')
      from public.agency_audit_log l
     where l.agency_id = v_agency and l.target_label in (v_numero, p_rental_id::text)
       and l.action in ('rental_created', 'contract_signed', 'departure_check_confirmed', 'rental_started', 'payment_recorded')
     order by l.created_at;
end;
$$;
revoke all on function public.rental_team(uuid) from public, anon;
grant execute on function public.rental_team(uuid) to authenticated;
