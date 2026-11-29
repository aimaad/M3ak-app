-- M3ak — BUG corrigé : la clôture du retour échouait avec « vehicle_status_locked ».
--
-- Cause : depuis 0072, un utilisateur connecté ne peut plus quitter le statut « en_location » à la main. La fonction de retour
-- (complete_rental_with_contract) s'exécute avec les droits de l'utilisateur et fait justement ce changement (en_location → à inspecter) : le verrou
-- la bloquait donc, et AUCUNE location ne pouvait plus être clôturée. Le test existant ne le voyait pas (sa voiture n'était pas « en_location »).
--
-- Correction : la fonction de retour lève, le temps de SA mise à jour (dans sa transaction seulement), un indicateur interne que le verrou reconnaît.
-- Un utilisateur ne peut pas poser cet indicateur lui-même : l'API ne lui expose aucune fonction qui le fasse. Le changement manuel reste refusé.

create or replace function public.restrict_vehicle_status_change()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if NEW.statut is not distinct from OLD.statut then
    return NEW;
  end if;
  -- Hors changement manuel (déclencheur, fonction du serveur, rôle de service) : on ne touche à rien.
  if pg_trigger_depth() > 1 or current_user not in ('authenticated', 'anon') then
    return NEW;
  end if;
  -- Changement fait par la fonction de retour (indicateur posé le temps de sa mise à jour).
  if coalesce(current_setting('m3ak.system_status_change', true), '') = '1' then
    return NEW;
  end if;
  if OLD.statut::text = 'en_location'
     or (NEW.statut::text in ('maintenance', 'en_preparation', 'indisponible') and public.vehicle_open_rentals(NEW.id)) then
    raise exception 'vehicle_status_locked' using errcode = 'P0001';
  end if;
  return NEW;
end;
$$;

create or replace function public.complete_rental_with_contract(
  p_rental_id uuid,
  p_contract_id uuid,
  p_km_retour int,
  p_carburant_retour int,
  p_etat_retour public.vehicle_condition,
  p_accessoires_retour jsonb,
  p_observations_retour text,
  p_retard_minutes int,
  p_frais_retard_propose numeric,
  p_frais_carburant_propose numeric,
  p_frais_justification text,
  p_appliquer_frais boolean
)
returns void
language plpgsql
as $$
declare
  v_rental record;
  v_contract record;
  v_vehicle_statut public.vehicle_status;
begin
  select id, vehicle_id, statut, frais_supplementaires into v_rental from public.rentals where id = p_rental_id;
  if v_rental is null then
    raise exception 'rental_not_found';
  end if;
  if v_rental.statut <> 'en_cours' then
    raise exception 'rental_return_already_recorded_or_invalid_state: %', v_rental.statut;
  end if;

  select id, statut into v_contract from public.contracts where id = p_contract_id and rental_id = p_rental_id;
  if v_contract is null then
    raise exception 'contract_not_found_for_rental';
  end if;
  if v_contract.statut <> 'en_cours' then
    raise exception 'contract_not_in_progress: %', v_contract.statut;
  end if;

  update public.rentals
  set
    statut = 'terminee',
    date_retour_reel = now(),
    km_retour = p_km_retour,
    carburant_retour = p_carburant_retour,
    frais_supplementaires = case
      when p_appliquer_frais then coalesce(v_rental.frais_supplementaires, 0) + coalesce(p_frais_retard_propose, 0) + coalesce(p_frais_carburant_propose, 0)
      else v_rental.frais_supplementaires
    end
  where id = p_rental_id;

  -- Ne jamais écraser un véhicule déjà en maintenance/indisponible : le
  -- retour ne doit pas le rendre "disponible" ou "à inspecter" par-dessus
  -- une immobilisation déjà en place.
  -- Changement de statut fait par le retour lui-même (en_location → à inspecter) : le verrou « pas de changement manuel » ne doit pas le bloquer.
  perform set_config('m3ak.system_status_change', '1', true);
  select statut into v_vehicle_statut from public.vehicles where id = v_rental.vehicle_id;
  if v_vehicle_statut not in ('maintenance', 'indisponible') then
    update public.vehicles set statut = 'a_inspecter', kilometrage = p_km_retour where id = v_rental.vehicle_id;
  else
    update public.vehicles set kilometrage = p_km_retour where id = v_rental.vehicle_id;
  end if;
  perform set_config('m3ak.system_status_change', '', true);

  update public.contracts
  set
    statut = 'cloture',
    etat_retour = p_etat_retour,
    accessoires_retour = p_accessoires_retour,
    observations_retour = p_observations_retour,
    retard_minutes = p_retard_minutes,
    frais_retard_propose = p_frais_retard_propose,
    frais_carburant_propose = p_frais_carburant_propose,
    frais_justification = p_frais_justification,
    frais_appliques = p_appliquer_frais
  where id = p_contract_id;
end;
$$;

grant execute on function public.complete_rental_with_contract(uuid, uuid, int, int, public.vehicle_condition, jsonb, text, int, numeric, numeric, text, boolean) to authenticated;
