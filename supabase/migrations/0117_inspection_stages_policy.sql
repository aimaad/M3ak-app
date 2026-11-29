-- M3AK — le propriétaire choisit quelles parties de l'inspection se font : carrosserie (tour de la voiture), roues, intérieur.
-- Par défaut (comme avant) : les trois. Au moins une doit rester active (sinon : utiliser « l'inspection est facultative » et la passer).
-- Si la carrosserie est désactivée, le serveur n'exige plus les 8 faces pour autoriser le départ ou le retour.
alter table public.agency_departure_policies
  add column if not exists inspect_body boolean not null default true,
  add column if not exists inspect_wheels boolean not null default true,
  add column if not exists inspect_interior boolean not null default true;
alter table public.agency_departure_policies drop constraint if exists agency_departure_policies_one_stage;
alter table public.agency_departure_policies add constraint agency_departure_policies_one_stage check (inspect_body or inspect_wheels or inspect_interior);

CREATE OR REPLACE FUNCTION public.get_departure_policy(p_agency_id uuid)
 RETURNS agency_departure_policies
 LANGUAGE plpgsql
 STABLE
 SET search_path TO 'public'
AS $function$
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
    v_policy.payment_at_departure := 'acompte';
    v_policy.employees_can_validate_retenue := true;
    v_policy.capture_gps := true;
    v_policy.inspect_body := true;
    v_policy.inspect_wheels := true;
    v_policy.inspect_interior := true;
  end if;
  return v_policy;
end;
$function$;

CREATE OR REPLACE FUNCTION public.inspection_gate(p_rental_id uuid, p_type text)
 RETURNS text
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_agency uuid;
  v_mode text;
  r public.inspections%rowtype;
  v_faces int;
  v_body boolean;
begin
  select agency_id into v_agency from public.rentals where id = p_rental_id;
  if v_agency is null then return 'rental_not_found'; end if;
  -- Un utilisateur d'une autre agence ne doit rien apprendre sur cette location : même réponse que pour une location inexistante.
  if auth.uid() is not null and not public.is_agency_member(v_agency) then return 'rental_not_found'; end if;
  select case p_type when 'depart' then (p).inspection_depart_mode else (p).inspection_retour_mode end into v_mode
    from (select public.get_departure_policy(v_agency) as p) q;
  -- Le propriétaire peut désactiver l'inspection de la carrosserie (tour de la voiture) : les 8 faces ne sont alors plus exigées.
  select (public.get_departure_policy(v_agency)).inspect_body into v_body;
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
  if v_body and v_faces < 8 then return 'inspection_incomplete'; end if;
  return null;
end;
$function$;
