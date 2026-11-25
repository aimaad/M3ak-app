-- M3ak — partie 2 : le départ du client. Règles d'inspection de l'agence, saut tracé, verrous serveur, encaissement par les employés,
-- signature de l'état des lieux, empreinte du contrat.
--
-- Rien n'est supprimé ni modifié dans les données existantes. Les agences déjà créées reçoivent une ligne de réglages qui reproduit
-- EXACTEMENT leur comportement actuel (inspection « facultative », les employés peuvent encaisser) ; les nouvelles agences démarrent
-- avec « obligatoire » et « les employés ne peuvent pas encaisser ».

-- ------------------------------------------------------------------ 1. règles de départ de l'agence
alter table public.agency_departure_policies
  add column if not exists inspection_depart_mode text not null default 'facultative' check (inspection_depart_mode in ('obligatoire', 'facultative')),
  add column if not exists inspection_retour_mode text not null default 'facultative' check (inspection_retour_mode in ('obligatoire', 'facultative')),
  add column if not exists employees_can_collect boolean not null default true;
-- Les lignes existantes viennent de recevoir l'ancien comportement ; les futures lignes auront les valeurs des nouvelles agences.
alter table public.agency_departure_policies
  alter column inspection_depart_mode set default 'obligatoire',
  alter column inspection_retour_mode set default 'obligatoire',
  alter column employees_can_collect set default false;

insert into public.agency_departure_policies (agency_id, inspection_depart_mode, inspection_retour_mode, employees_can_collect)
select a.id, 'facultative', 'facultative', true from public.agencies a
where not exists (select 1 from public.agency_departure_policies p where p.agency_id = a.id);

create or replace function public.get_departure_policy(p_agency_id uuid)
returns public.agency_departure_policies
language plpgsql
stable
set search_path = public
as $$
declare
  v_policy public.agency_departure_policies;
begin
  select * into v_policy from public.agency_departure_policies where agency_id = p_agency_id;
  if v_policy.agency_id is null then
    v_policy.agency_id := p_agency_id;
    v_policy.block_departure := false;
    v_policy.require_customer_id_document := true;
    v_policy.require_driver_licence := true;
    v_policy.require_licence_valid_until_end := true;
    v_policy.require_manual_confirmation := true;
    v_policy.confirmation_role := 'employee';
    v_policy.max_additional_drivers := 3;
    v_policy.require_id_at_rental := false;
    v_policy.require_licence_at_customer := true;
    v_policy.allow_skip_inspection := true;
    v_policy.allow_decline_ai := true;
    v_policy.inspection_depart_mode := 'obligatoire';
    v_policy.inspection_retour_mode := 'obligatoire';
    v_policy.employees_can_collect := false;
  end if;
  return v_policy;
end;
$$;

-- ------------------------------------------------------------------ 2. saut de l'inspection : raison obligatoire, tracé
alter table public.inspections
  add column if not exists skip_reason_code text check (skip_reason_code is null or skip_reason_code in ('client_presse', 'deja_inspectee', 'autre')),
  add column if not exists skip_reason_text text;

create or replace function public.inspection_v2_stamp()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_lat double precision;
  v_lon double precision;
begin
  if TG_OP = 'INSERT' then
    if NEW.version = 2 then
      -- Une seule inspection par location et par type (départ ou retour) : l'ancienne app, qui cherche « l'inspection de la location »,
      -- ne doit jamais en trouver deux.
      if NEW.rental_id is not null and exists (
        select 1 from public.inspections i
         where i.rental_id = NEW.rental_id
           and (i.type = NEW.type or (i.type::text in ('depart', 'reference') and NEW.type::text in ('depart', 'reference')))) then
        raise exception 'inspection_already_exists';
      end if;
      NEW.etat := coalesce(NEW.etat, 'brouillon');
      NEW.started_at := now();                       -- l'heure vient du serveur, jamais du téléphone
      NEW.employee_id := coalesce(auth.uid(), NEW.employee_id);
      if NEW.device_started_at is not null and abs(extract(epoch from (NEW.device_started_at - now()))) > 600 then
        NEW.quality := NEW.quality || jsonb_build_object('clock_skew_seconds', round(extract(epoch from (NEW.device_started_at - now()))));
      end if;
      select latitude, longitude into v_lat, v_lon from public.agencies where id = NEW.agency_id;
      if NEW.latitude is not null and NEW.longitude is not null and v_lat is not null and v_lon is not null
         and public.haversine_m(NEW.latitude, NEW.longitude, v_lat, v_lon) > 2000 then
        NEW.quality := NEW.quality || jsonb_build_object('far_from_agency_m', round(public.haversine_m(NEW.latitude, NEW.longitude, v_lat, v_lon)));
      end if;
    end if;
    return NEW;
  end if;

  if OLD.version = 2 then
    if OLD.etat = 'signee' then
      raise exception 'inspection_signed_immutable';
    end if;
    if NEW.version is distinct from OLD.version or NEW.started_at is distinct from OLD.started_at or NEW.agency_id is distinct from OLD.agency_id
       or NEW.rental_id is distinct from OLD.rental_id or NEW.vehicle_id is distinct from OLD.vehicle_id or NEW.type is distinct from OLD.type then
      raise exception 'inspection_core_immutable';
    end if;
    if NEW.etat = 'analysee' and OLD.etat <> 'analysee' then NEW.finished_at := now(); end if;
    if NEW.etat = 'signee' then NEW.signed_at := now(); end if;
  end if;
  return NEW;
end;
$$;

-- « Obligatoire » : personne (pas même le propriétaire) ne peut ignorer l'inspection. « Facultative » : les règles d'avant s'appliquent.
create or replace function public.enforce_inspection_skip_policy()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_skip boolean;
  v_decline boolean;
  v_mode text;
begin
  if NEW.skipped and (TG_OP = 'INSERT' or not OLD.skipped) and NEW.type::text in ('depart', 'retour') then
    select case NEW.type::text when 'depart' then (p).inspection_depart_mode else (p).inspection_retour_mode end into v_mode
      from (select public.get_departure_policy(NEW.agency_id) as p) q;
    if v_mode = 'obligatoire' then
      raise exception 'inspection_skip_not_allowed';
    end if;
  end if;

  if public.is_agency_manager(NEW.agency_id) then
    return NEW;
  end if;

  select coalesce(allow_skip_inspection, true), coalesce(allow_decline_ai, true)
    into v_skip, v_decline
    from public.agency_departure_policies where agency_id = NEW.agency_id;
  v_skip := coalesce(v_skip, true);
  v_decline := coalesce(v_decline, true);

  if not v_skip and NEW.skipped and (TG_OP = 'INSERT' or not OLD.skipped) then
    raise exception 'inspection_skip_not_allowed';
  end if;
  if not v_decline and NEW.analysis_status = 'refusee' and (TG_OP = 'INSERT' or OLD.analysis_status is distinct from 'refusee') then
    raise exception 'inspection_decline_not_allowed';
  end if;
  return NEW;
end;
$$;

-- Passer l'inspection : seulement si l'agence l'a laissée « facultative », avec une raison, tracé (qui, quand, pourquoi).
create or replace function public.skip_inspection(p_rental_id uuid, p_type text, p_reason_code text, p_reason_text text default null)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_rental public.rentals%rowtype;
  v_policy public.agency_departure_policies;
  v_existing public.inspections%rowtype;
  v_id uuid;
begin
  select * into v_rental from public.rentals where id = p_rental_id;
  if not found then raise exception 'rental_not_found'; end if;
  if not public.is_agency_member(v_rental.agency_id) then raise exception 'forbidden'; end if;
  if p_type not in ('depart', 'retour') then raise exception 'inspection_type_invalid'; end if;
  if p_reason_code is null or p_reason_code not in ('client_presse', 'deja_inspectee', 'autre') then raise exception 'skip_reason_required'; end if;
  if p_reason_code = 'autre' and length(btrim(coalesce(p_reason_text, ''))) < 3 then raise exception 'skip_reason_required'; end if;

  v_policy := public.get_departure_policy(v_rental.agency_id);
  if (case p_type when 'depart' then v_policy.inspection_depart_mode else v_policy.inspection_retour_mode end) = 'obligatoire' then
    raise exception 'inspection_skip_not_allowed';
  end if;
  if not v_policy.allow_skip_inspection and not public.is_agency_manager(v_rental.agency_id) then
    raise exception 'inspection_skip_not_allowed';
  end if;

  select * into v_existing from public.inspections where rental_id = p_rental_id and type::text = p_type order by created_at desc limit 1;
  if found then
    if v_existing.version <> 2 or v_existing.etat in ('analysee', 'signee') then raise exception 'inspection_exists'; end if;
    update public.inspections
       set skipped = true, statut = 'terminee', skip_reason_code = p_reason_code, skip_reason_text = nullif(btrim(coalesce(p_reason_text, '')), '')
     where id = v_existing.id;
    v_id := v_existing.id;
  else
    insert into public.inspections (agency_id, rental_id, vehicle_id, type, version, statut, skipped, skip_reason_code, skip_reason_text)
    values (v_rental.agency_id, p_rental_id, v_rental.vehicle_id, p_type::public.inspection_type, 2, 'terminee', true, p_reason_code, nullif(btrim(coalesce(p_reason_text, '')), ''))
    returning id into v_id;
  end if;
  perform public.audit_inspection(v_id, 'inspection_skipped', jsonb_build_object('type', p_type, 'reason', p_reason_code, 'text', nullif(btrim(coalesce(p_reason_text, '')), '')));
  return v_id;
end;
$$;
revoke all on function public.skip_inspection(uuid, text, text, text) from public;
grant execute on function public.skip_inspection(uuid, text, text, text) to authenticated;

-- ------------------------------------------------------------------ 3. verrou serveur : le départ et la clôture exigent l'inspection
-- Retourne NULL si tout est en règle, sinon la raison. Compte les anciennes inspections (photos de l'ancienne table) comme avant.
create or replace function public.inspection_gate(p_rental_id uuid, p_type text)
returns text
language plpgsql
security definer
stable
set search_path = public
as $$
declare
  v_agency uuid;
  v_mode text;
  r public.inspections%rowtype;
  v_faces int;
begin
  select agency_id into v_agency from public.rentals where id = p_rental_id;
  if v_agency is null then return 'rental_not_found'; end if;
  select case p_type when 'depart' then (p).inspection_depart_mode else (p).inspection_retour_mode end into v_mode
    from (select public.get_departure_policy(v_agency) as p) q;
  -- Au retour, « facultative » = comportement d'avant : rien n'est exigé par le serveur (l'app demande quand même une raison pour passer).
  if p_type = 'retour' and v_mode = 'facultative' then return null; end if;

  -- Première inspection d'une voiture (« référence ») faite pendant le départ : elle compte comme l'inspection de départ.
  select * into r from public.inspections
   where rental_id = p_rental_id and type::text = any (case p_type when 'depart' then array['depart', 'reference'] else array['retour'] end)
   order by created_at desc limit 1;
  if not found then return 'inspection_required'; end if;

  if r.version = 1 then
    if r.statut in ('terminee', 'validee') and not r.skipped and (select count(*) from public.inspection_photos where inspection_id = r.id) >= 8 then return null; end if;
    if r.skipped and v_mode = 'facultative' and r.statut in ('terminee', 'validee') then return null; end if;
    return 'inspection_required';
  end if;

  if r.skipped then
    if v_mode <> 'facultative' then return 'inspection_skip_forbidden'; end if;
    if r.skip_reason_code is null then return 'inspection_skip_reason_required'; end if;
    -- Même quand l'inspection est passée : kilométrage et photo du tableau de bord.
    if r.kilometrage is null or not exists (select 1 from public.inspection_v2_photos where inspection_id = r.id and angle = 'tableau_de_bord' and validation <> 'refusee') then
      return 'inspection_dashboard_required';
    end if;
    return null;
  end if;

  if r.etat not in ('analysee', 'signee') then return 'inspection_required'; end if;
  select count(distinct coalesce(detected_face, case angle when 'lateral_droit' then 'droite' when 'lateral_gauche' then 'gauche' else angle end)) into v_faces
    from public.inspection_v2_photos
   where inspection_id = r.id and kind = 'face' and angle not like 'jante\_%' and validation <> 'refusee';
  if v_faces < 8 then return 'inspection_incomplete'; end if;
  return null;
end;
$$;
revoke all on function public.inspection_gate(uuid, text) from public;
grant execute on function public.inspection_gate(uuid, text) to authenticated;

create or replace function public.rentals_inspection_gate()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_reason text;
begin
  if auth.uid() is null then return NEW; end if;     -- tâches du système
  if NEW.statut::text = 'en_cours' and OLD.statut::text is distinct from 'en_cours' then
    v_reason := public.inspection_gate(NEW.id, 'depart');
    if v_reason is not null then raise exception 'departure_inspection_required: %', v_reason; end if;
  elsif NEW.statut::text = 'terminee' and OLD.statut::text is distinct from 'terminee' then
    v_reason := public.inspection_gate(NEW.id, 'retour');
    if v_reason is not null then raise exception 'return_inspection_required: %', v_reason; end if;
  end if;
  return NEW;
end;
$$;
drop trigger if exists trg_rentals_inspection_gate on public.rentals;
create trigger trg_rentals_inspection_gate before update of statut on public.rentals for each row execute function public.rentals_inspection_gate();

-- La fonction de départ utilise la MÊME règle (une seule vérité).
create or replace function public.start_rental_with_contract(
  p_rental_id uuid,
  p_contract_id uuid,
  p_km_depart int,
  p_carburant_depart int,
  p_etat_depart public.vehicle_condition,
  p_accessoires_depart jsonb,
  p_observations_depart text
)
returns void
language plpgsql
as $$
declare
  v_rental record;
  v_contract record;
  v_check jsonb;
  v_reason text;
begin
  select id, vehicle_id, statut into v_rental from public.rentals where id = p_rental_id;
  if v_rental is null then
    raise exception 'rental_not_found';
  end if;
  if v_rental.statut not in ('confirmee', 'reservee') then
    raise exception 'rental_departure_already_recorded_or_invalid_state: %', v_rental.statut;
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

-- ------------------------------------------------------------------ 4. « Valider l'état » marque aussi l'ancienne colonne de statut (l'ancienne app voit « terminée »)
create or replace function public.validate_inspection_state(p_inspection_id uuid)
returns int
language plpgsql
security definer
set search_path = public
as $$
declare
  v_insp public.inspections%rowtype;
  v_f public.inspection_findings%rowtype;
  v_damage uuid;
  v_created int := 0;
begin
  select * into v_insp from public.inspections where id = p_inspection_id;
  if not found or v_insp.version <> 2 then raise exception 'inspection_not_found'; end if;
  if not public.is_agency_member(v_insp.agency_id) then raise exception 'forbidden'; end if;
  if v_insp.etat = 'signee' then raise exception 'inspection_signed_immutable'; end if;
  if exists (select 1 from public.inspection_findings where inspection_id = p_inspection_id and decision = 'propose') then
    raise exception 'findings_pending';
  end if;
  if exists (select 1 from public.inspection_findings where inspection_id = p_inspection_id and decision = 'confirme'
             and vehicle_damage_id is null and matches_damage_id is null and closeup_photo_id is null) then
    raise exception 'closeup_required';
  end if;

  for v_f in select * from public.inspection_findings where inspection_id = p_inspection_id and decision = 'confirme' and vehicle_damage_id is null loop
    if v_f.matches_damage_id is not null then
      v_damage := v_f.matches_damage_id;
    else
      insert into public.vehicle_damages (
        agency_id, vehicle_id, zone, type, gravite, source, first_seen_inspection_id, attribution, attributed_rental_id,
        before_inspection_id, after_inspection_id, after_photo_id, confirmed_by, confirmed_at
      ) values (
        v_insp.agency_id, v_insp.vehicle_id, v_f.zone, v_f.type, v_f.gravite, case when v_f.manual then 'manuel' else 'inspection' end, p_inspection_id,
        case when v_insp.type = 'retour' and v_insp.rental_id is not null then 'location' else 'agence' end,
        case when v_insp.type = 'retour' then v_insp.rental_id else null end,
        null, p_inspection_id, coalesce(v_f.closeup_photo_id, v_f.photo_id), v_f.decided_by, v_f.decided_at
      ) returning id into v_damage;
      v_created := v_created + 1;
    end if;
    update public.inspection_findings set vehicle_damage_id = v_damage where id = v_f.id;
  end loop;

  if v_insp.etat is distinct from 'analysee' then
    update public.inspections set etat = 'analysee', statut = 'terminee', finished_at = coalesce(finished_at, now()) where id = p_inspection_id;
  end if;
  perform public.audit_inspection(p_inspection_id, 'state_validated', jsonb_build_object('new_damages', v_created));
  return v_created;
end;
$$;
revoke all on function public.validate_inspection_state(uuid) from public;
grant execute on function public.validate_inspection_state(uuid) to authenticated;

-- ------------------------------------------------------------------ 5. signature de l'état des lieux (carte des dommages) par le client
create or replace function public.sign_inspection(p_inspection_id uuid, p_signature_path text, p_signature_sha256 text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_insp public.inspections%rowtype;
begin
  select * into v_insp from public.inspections where id = p_inspection_id;
  if not found or v_insp.version <> 2 then raise exception 'inspection_not_found'; end if;
  if not public.is_agency_member(v_insp.agency_id) then raise exception 'forbidden'; end if;
  if v_insp.skipped or v_insp.etat <> 'analysee' then raise exception 'inspection_not_signable'; end if;
  if p_signature_sha256 !~ '^[0-9a-f]{64}$' or length(coalesce(p_signature_path, '')) < 3 then raise exception 'signature_invalid'; end if;
  update public.inspections set signature_path = p_signature_path, signature_sha256 = p_signature_sha256, etat = 'signee' where id = p_inspection_id;
end;
$$;
revoke all on function public.sign_inspection(uuid, text, text) from public;
grant execute on function public.sign_inspection(uuid, text, text) to authenticated;

-- ------------------------------------------------------------------ 6. encaissement par les employés
create or replace function public.guard_employee_payments()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_agency uuid := case when TG_OP = 'DELETE' then OLD.agency_id else NEW.agency_id end;
begin
  if auth.uid() is null or public.is_agency_manager(v_agency) then return case when TG_OP = 'DELETE' then OLD else NEW end; end if;
  if (public.get_departure_policy(v_agency)).employees_can_collect then return case when TG_OP = 'DELETE' then OLD else NEW end; end if;
  raise exception 'employee_collect_not_allowed';
end;
$$;
drop trigger if exists trg_payments_employee_guard on public.payments;
create trigger trg_payments_employee_guard before insert or update or delete on public.payments for each row execute function public.guard_employee_payments();

-- Caution : un employé ne peut pas modifier les montants ni le statut (restitution, retenue) si l'agence ne l'y autorise pas ;
-- il peut seulement indiquer « caution reçue » (un fait, sans montant).
alter table public.deposits
  add column if not exists received_at timestamptz,
  add column if not exists received_by uuid references auth.users (id);

create or replace function public.guard_employee_deposits()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null or public.is_agency_manager(NEW.agency_id) then return NEW; end if;
  if (public.get_departure_policy(NEW.agency_id)).employees_can_collect then return NEW; end if;
  if NEW.montant_bloque is distinct from OLD.montant_bloque or NEW.montant_retenu is distinct from OLD.montant_retenu
     or NEW.montant_restitue is distinct from OLD.montant_restitue or NEW.statut is distinct from OLD.statut then
    raise exception 'employee_collect_not_allowed';
  end if;
  return NEW;
end;
$$;
drop trigger if exists trg_deposits_employee_guard on public.deposits;
create trigger trg_deposits_employee_guard before update on public.deposits for each row execute function public.guard_employee_deposits();

create or replace function public.set_deposit_received(p_rental_id uuid, p_received boolean)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_agency uuid;
begin
  select agency_id into v_agency from public.rentals where id = p_rental_id;
  if v_agency is null or not public.is_agency_member(v_agency) then raise exception 'forbidden'; end if;
  update public.deposits
     set received_at = case when p_received then now() else null end, received_by = case when p_received then auth.uid() else null end
   where rental_id = p_rental_id;
end;
$$;
revoke all on function public.set_deposit_received(uuid, boolean) from public;
grant execute on function public.set_deposit_received(uuid, boolean) to authenticated;

-- ------------------------------------------------------------------ 7. empreinte (SHA-256) du contrat signé : posée une fois (avec le fichier scellé), jamais modifiée
alter table public.contracts
  add column if not exists pdf_sha256 text check (pdf_sha256 is null or pdf_sha256 ~ '^[0-9a-f]{64}$'),
  add column if not exists pdf_sealed_at timestamptz,
  add column if not exists pdf_sealed_path text;

create or replace function public.contracts_seal_guard()
returns trigger
language plpgsql
as $$
begin
  if OLD.pdf_sha256 is not null and (NEW.pdf_sha256 is distinct from OLD.pdf_sha256 or NEW.pdf_sealed_at is distinct from OLD.pdf_sealed_at or NEW.pdf_sealed_path is distinct from OLD.pdf_sealed_path) then
    raise exception 'contract_seal_immutable';
  end if;
  if NEW.pdf_sha256 is not null and OLD.pdf_sha256 is null then NEW.pdf_sealed_at := now(); end if;
  return NEW;
end;
$$;
drop trigger if exists trg_contracts_seal_guard on public.contracts;
create trigger trg_contracts_seal_guard before update on public.contracts for each row execute function public.contracts_seal_guard();
