-- M3ak — BUG corrigé : après un retour, la voiture restait « à inspecter » (et « Inspecter » réapparaissait à chaque ouverture de Flotte) alors que l'inspection de retour
-- venait d'être faite. Le parcours de retour exige l'inspection AVANT la clôture ; la clôture remettait pourtant toujours la voiture « à inspecter », et rien ne la libérait ensuite.
--
--  * `return_inspection_done(location)` : une inspection de retour existe et n'a pas été passée (v2 : analysée ou signée ; ancienne : terminée ou validée).
--  * La clôture met la voiture « disponible » si l'inspection de retour est faite, « à inspecter » sinon (inspection facultative passée, ou jamais faite).
--  * Une voiture « à inspecter » est libérée dès que l'inspection de retour de sa DERNIÈRE location terminée est faite après coup (depuis Flotte, par exemple).
--  * Une seule fois : les voitures déjà « à inspecter » dont la dernière location a une inspection de retour faite repassent « disponible ».
-- Une voiture en maintenance ou indisponible n'est jamais changée.
-- (La clôture s'exécute avec les droits de l'utilisateur : la condition « inspection faite » y est écrite en toutes lettres ; la fonction `return_inspection_done` sert au déclencheur et à la mise à jour unique.)

create or replace function public.return_inspection_done(p_rental_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.inspections i
     where i.rental_id = p_rental_id and i.type::text = 'retour' and not coalesce(i.skipped, false)
       and ((i.version = 2 and i.etat in ('analysee', 'signee')) or (i.version = 1 and i.statut::text in ('terminee', 'validee')))
  );
$$;
revoke all on function public.return_inspection_done(uuid) from public, anon, authenticated;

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
    -- Inspection de retour DÉJÀ faite (le parcours de retour l'exige avant la clôture) : la voiture est disponible. Sinon (inspection passée ou jamais faite) : à inspecter.
    update public.vehicles set statut = case when exists (select 1 from public.inspections i where i.rental_id = p_rental_id and i.type::text = 'retour' and not coalesce(i.skipped, false)
                                                                   and ((i.version = 2 and i.etat in ('analysee', 'signee')) or (i.version = 1 and i.statut::text in ('terminee', 'validee')))) then 'disponible'::public.vehicle_status else 'a_inspecter'::public.vehicle_status end, kilometrage = p_km_retour where id = v_rental.vehicle_id;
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

-- Inspection de retour faite APRÈS la clôture : la voiture « à inspecter » est libérée (si c'est bien l'inspection de sa dernière location terminée).
create or replace function public.free_vehicle_after_return_inspection()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if NEW.type::text <> 'retour' or NEW.rental_id is null or not public.return_inspection_done(NEW.rental_id) then return NEW; end if;
  update public.vehicles v set statut = 'disponible'
   where v.id = NEW.vehicle_id and v.statut::text = 'a_inspecter'
     and NEW.rental_id = (select r.id from public.rentals r where r.vehicle_id = v.id and r.statut::text = 'terminee' order by r.date_retour_reel desc nulls last, r.created_at desc limit 1);
  return NEW;
end;
$$;
revoke all on function public.free_vehicle_after_return_inspection() from public, anon, authenticated;
drop trigger if exists trg_free_vehicle_after_return_inspection on public.inspections;
create trigger trg_free_vehicle_after_return_inspection
  after insert or update of etat, statut, skipped on public.inspections
  for each row execute function public.free_vehicle_after_return_inspection();

-- Une seule fois : les voitures déjà « à inspecter » alors que l'inspection de retour de leur dernière location terminée est faite.
update public.vehicles v set statut = 'disponible'
 where v.statut::text = 'a_inspecter'
   and public.return_inspection_done((select r.id from public.rentals r where r.vehicle_id = v.id and r.statut::text = 'terminee' order by r.date_retour_reel desc nulls last, r.created_at desc limit 1));

