-- M3ak — le départ n'est possible que le jour prévu ; bouton « Avancer le départ à aujourd'hui ».
--   * start_rental_with_contract refuse si la date de début prévue n'est pas AUJOURD'HUI (heure locale de l'agence : Africa/Casablanca).
--     Erreur : departure_wrong_day: AAAA-MM-JJ  (l'app affiche « Départ prévu le … »).
--   * advance_rental_start_to_today : met le début prévu à maintenant (la fin ne bouge pas), SANS recalculer le prix,
--     avec trace dans l'historique (ancien début, nouveau début, qui, heure serveur). Réservé à qui peut gérer la location.

create or replace function public.start_rental_with_contract(
  p_rental_id uuid, p_contract_id uuid, p_km_depart integer, p_carburant_depart integer,
  p_etat_depart vehicle_condition, p_accessoires_depart jsonb, p_observations_depart text)
returns void
language plpgsql
as $$
declare
  v_rental record;
  v_contract record;
  v_check jsonb;
  v_reason text;
begin
  select id, vehicle_id, statut, date_debut_prevue into v_rental from public.rentals where id = p_rental_id;
  if v_rental is null then
    raise exception 'rental_not_found';
  end if;
  if v_rental.statut not in ('confirmee', 'reservee') then
    raise exception 'rental_departure_already_recorded_or_invalid_state: %', v_rental.statut;
  end if;
  if (v_rental.date_debut_prevue at time zone 'Africa/Casablanca')::date <> (now() at time zone 'Africa/Casablanca')::date then
    raise exception 'departure_wrong_day: %', (v_rental.date_debut_prevue at time zone 'Africa/Casablanca')::date;
  end if;

  select id, statut into v_contract from public.contracts where id = p_contract_id and rental_id = p_rental_id;
  if v_contract is null then
    raise exception 'contract_not_found_for_rental';
  end if;
  if v_contract.statut <> 'signe' then
    raise exception 'contract_not_signed: %', v_contract.statut;
  end if;

  v_reason := public.inspection_gate(p_rental_id, 'depart');
  if v_reason is not null then
    raise exception 'departure_inspection_required: %', v_reason;
  end if;

  v_check := public.rental_departure_check(p_rental_id);
  if (v_check ->> 'enforced')::boolean and not (v_check ->> 'ok')::boolean then
    raise exception 'departure_requirements_not_met';
  end if;

  update public.rentals
  set statut = 'en_cours', date_depart_reel = now(), km_depart = p_km_depart, carburant_depart = p_carburant_depart
  where id = p_rental_id;

  update public.vehicles
  set statut = 'en_location', kilometrage = p_km_depart
  where id = v_rental.vehicle_id;

  update public.contracts
  set statut = 'en_cours', etat_depart = p_etat_depart, accessoires_depart = p_accessoires_depart, observations_depart = p_observations_depart
  where id = p_contract_id;
end;
$$;

create or replace function public.advance_rental_start_to_today(p_rental_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_r public.rentals%rowtype;
  v_now timestamptz := now();
begin
  if auth.uid() is null or not public.can_access_rental(p_rental_id) then raise exception 'rental_not_found'; end if;
  select * into v_r from public.rentals where id = p_rental_id;
  if v_r.statut not in ('confirmee', 'reservee') then raise exception 'rental_departure_already_recorded_or_invalid_state: %', v_r.statut; end if;
  if (v_r.date_debut_prevue at time zone 'Africa/Casablanca')::date = (v_now at time zone 'Africa/Casablanca')::date then return; end if;
  if v_r.date_fin_prevue <= v_now then raise exception 'rental_end_in_past'; end if;

  perform set_config('m3ak.system', '1', true);
  update public.rentals set date_debut_prevue = v_now where id = p_rental_id;
  -- Le déclencheur de prix a recalculé : on remet exactement les anciens montants (le départ avancé ne change pas le prix).
  update public.rentals set duree_jours = v_r.duree_jours, prix_jour_applique = v_r.prix_jour_applique,
         sous_total = v_r.sous_total, prix_total = v_r.prix_total
   where id = p_rental_id;
  perform set_config('m3ak.system', '0', true);

  perform public.audit_event(v_r.agency_id, 'rental_start_advanced', p_rental_id::text, jsonb_build_object(
    'changed_at', v_now, 'debut_old', v_r.date_debut_prevue, 'debut_new', v_now, 'prix_inchange', true));
end;
$$;

revoke all on function public.advance_rental_start_to_today(uuid) from public, anon;
grant execute on function public.advance_rental_start_to_today(uuid) to authenticated;
