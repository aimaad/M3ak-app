-- M3ak — audit de sécurité des fonctions : plus aucune fonction ne renseigne un utilisateur d'une autre agence (ni un utilisateur sans agence).
--
-- Trouvé par l'audit automatique (supabase/tests/security-audit.test.sql), qui essaie CHAQUE fonction appelable avec les vrais identifiants de l'agence A
-- depuis l'agence B, un compte sans agence et un visiteur anonyme, et compare avec la réponse pour un identifiant inexistant :
--   * late_extension_quote            : montants de prolongation d'une location de n'importe quelle agence ;
--   * member_display_name             : noms des membres de n'importe quelle agence ;
--   * inspection_gate                 : état de l'inspection d'une location (même pour un visiteur anonyme) ;
--   * effective_due_rules             : règles d'échéances d'une autre agence ;
--   * accessory_available             : stock d'accessoires d'une autre agence ;
--   * vehicle_open_rentals            : « cette voiture a-t-elle une location ouverte ? » pour n'importe quelle voiture ;
--   * agency_has_access               : abonnement actif / suspendu de n'importe quelle agence (même pour un visiteur anonyme).
-- Règle commune : « membre de l'agence concernée » (ou tâche du système sans utilisateur, ou administrateur de la plateforme) ; sinon la réponse est celle d'un objet inexistant.

create or replace function public.agency_has_access(p_agency_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select case
    when auth.uid() is null
      or exists (select 1 from public.agency_members m where m.agency_id = p_agency_id and m.user_id = auth.uid())
      or exists (select 1 from public.platform_admins pa where pa.user_id = auth.uid())
    then coalesce((select not a.suspended and (a.access_until is null or a.access_until > now()) from public.agencies a where a.id = p_agency_id), false)
    else false
  end;
$$;
revoke execute on function public.agency_has_access(uuid) from public, anon;
grant execute on function public.agency_has_access(uuid) to authenticated, service_role;

-- Un utilisateur qui n'est pas membre reçoit « not_allowed » (et non « access_expired », qui révélerait l'état de l'abonnement d'une autre agence).
create or replace function public.create_agency_invite(p_agency_id uuid, p_email text, p_prenom text, p_nom text, p_role public.agency_role, p_branch_id uuid default null)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is not null and not exists (select 1 from public.agency_members m where m.agency_id = p_agency_id and m.user_id = auth.uid()) then
    raise exception 'not_allowed';
  end if;
  if not public.agency_has_access(p_agency_id) then
    raise exception 'access_expired';
  end if;
  return public.create_agency_invite_unchecked(p_agency_id, p_email, p_prenom, p_nom, p_role, p_branch_id);
end;
$$;

create or replace function public.accessory_available(p_agency_id uuid, p_key text, p_start timestamptz, p_end timestamptz, p_exclude_rental uuid default null)
returns int
language sql
stable
security definer
set search_path = public
as $$
  select case when e.stock is null then null
              else greatest(0, e.stock - coalesce((
                select sum(a.quantity) from public.rental_accessories a join public.rentals r on r.id = a.rental_id
                 where a.agency_id = p_agency_id and a.equipment_key = p_key and r.id is distinct from p_exclude_rental
                   and r.statut::text in ('en_attente_confirmation', 'reservee', 'confirmee', 'en_cours')
                   and tstzrange(r.date_debut_prevue, r.date_fin_prevue, '[)') && tstzrange(p_start, p_end, '[)')), 0))::int end
    from public.agency_equipment e where e.agency_id = p_agency_id and e.key = p_key
     and (auth.uid() is null or public.is_agency_member(p_agency_id));
$$;
revoke execute on function public.accessory_available(uuid, text, timestamptz, timestamptz, uuid) from public, anon;

create or replace function public.member_display_name(target_agency_id uuid, target_user_id uuid)
returns text
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(nullif(trim(coalesce(m.prenom, '') || ' ' || coalesce(m.nom, '')), ''), m.nom_complet)
  from public.agency_members m
  where m.agency_id = target_agency_id and m.user_id = target_user_id
    and (auth.uid() is null or public.is_agency_member(target_agency_id));
$$;
revoke execute on function public.member_display_name(uuid, uuid) from public, anon;

create or replace function public.vehicle_open_rentals(p_vehicle uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (select 1 from public.rentals r where r.vehicle_id = p_vehicle and r.statut::text not in ('terminee', 'annulee')
                  and (auth.uid() is null or public.is_agency_member(r.agency_id)));
$$;
revoke execute on function public.vehicle_open_rentals(uuid) from public, anon;

create or replace function public.effective_due_rules(p_agency uuid)
returns table (kind text, enabled boolean, repeat_km int, repeat_months int)
language sql
stable
security definer
set search_path = public
as $$
  select d.kind,
         coalesce(r.enabled, true),
         case when r.agency_id is null then d.repeat_km else r.repeat_km end,
         case when r.agency_id is null then d.repeat_months else r.repeat_months end
  from (values
    ('vidange', 10000, null::int),
    ('freins', 30000, null::int),
    ('pneus', 40000, null::int),
    ('assurance', null::int, null::int),
    ('visite_technique', null::int, null::int),
    ('vignette', null::int, null::int)
  ) as d (kind, repeat_km, repeat_months)
  left join public.agency_due_rules r on r.agency_id = p_agency and r.kind = d.kind
  where auth.uid() is null or public.is_agency_member(p_agency);
$$;
revoke execute on function public.effective_due_rules(uuid) from public, anon;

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
begin
  select agency_id into v_agency from public.rentals where id = p_rental_id;
  if v_agency is null then return 'rental_not_found'; end if;
  -- Un utilisateur d'une autre agence ne doit rien apprendre sur cette location : même réponse que pour une location inexistante.
  if auth.uid() is not null and not public.is_agency_member(v_agency) then return 'rental_not_found'; end if;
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
$function$;
revoke execute on function public.inspection_gate(uuid, text) from public, anon;
grant execute on function public.inspection_gate(uuid, text) to authenticated;

CREATE OR REPLACE FUNCTION public.late_extension_quote(p_rental_id uuid)
 RETURNS TABLE(real_return timestamp with time zone, minutes integer, new_end timestamp with time zone, price_before numeric, price_after numeric, amount numeric, prorata boolean, daily numeric)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  r public.rentals%rowtype;
  s public.agency_inspection_settings%rowtype;
  v_ret timestamptz;
  v_mins int;
  v_old record;
  v_new record;
  v_acc numeric;
  v_before numeric;
  v_after numeric;
  v_daily numeric;
begin
  select * into r from public.rentals where id = p_rental_id;
  if not found then return; end if;
  if auth.uid() is not null and not public.is_agency_manager(r.agency_id) then return; end if;   -- propriétaire et responsable de CETTE agence seulement
  select * into s from public.agency_inspection_settings where agency_id = r.agency_id;
  if not found or s.late_mode <> 'extend' then return; end if;
  select coalesce((select started_at from public.inspections where rental_id = r.id and type::text = 'retour' and version = 2 order by created_at desc limit 1), r.date_retour_reel, now()) into v_ret;
  v_mins := floor(extract(epoch from (v_ret - r.date_fin_prevue)) / 60);
  if v_mins <= s.late_tolerance_minutes then return; end if;
  select * into v_old from public.rental_base_price(r.vehicle_id, r.date_debut_prevue, r.date_fin_prevue);
  select * into v_new from public.rental_base_price(r.vehicle_id, r.date_debut_prevue, v_ret);
  v_acc := coalesce((select sum(quantity * unit_price) from public.rental_accessories where rental_id = r.id), 0);   -- par jour
  v_before := greatest(0, round(v_old.sous_total + v_old.duree * v_acc + coalesce(r.frais_supplementaires, 0) - coalesce(r.remise_montant, 0), 2));
  v_daily := round(v_old.sous_total / v_old.duree + v_acc, 2);
  if s.late_extension_prorata then
    v_after := v_before + round(v_daily * v_mins / 1440.0, 2);
  else
    v_after := greatest(0, round(v_new.sous_total + v_new.duree * v_acc + coalesce(r.frais_supplementaires, 0) - coalesce(r.remise_montant, 0), 2));
  end if;
  return query select v_ret, v_mins, v_ret, v_before, v_after, greatest(0, v_after - v_before), s.late_extension_prorata, v_daily;
end;
$function$;


-- ------------------------------------------------------------------ plus aucune fonction ouverte à un visiteur ANONYME, sauf les petites fonctions d'aide aux droits
-- (is_* et can_* : les règles d'accès les évaluent aussi pour le rôle anonyme). Les fonctions de réglage, de calcul, de signature, d'invitation… exigent un compte connecté
-- et vérifient l'appartenance à l'agence ; l'exécution elle-même est maintenant refusée à l'anonyme, en plus.
do $$
declare
  f record;
begin
  for f in select p.oid::regprocedure as sig, has_function_privilege('authenticated', p.oid, 'execute') as for_users from pg_proc p
            where p.pronamespace = 'public'::regnamespace and p.prokind = 'f' and p.proname !~ '^(is_|can_)' and has_function_privilege('anon', p.oid, 'execute') loop
    -- Les utilisateurs connectés gardent leur droit (accordé explicitement, il ne dépendra plus du droit « tout le monde ») ; l'anonyme le perd.
    if f.for_users then execute format('grant execute on function %s to authenticated', f.sig); end if;
    execute format('grant execute on function %s to service_role', f.sig);
    execute format('revoke execute on function %s from public, anon', f.sig);
  end loop;
end $$;
-- Et les futures fonctions ne sont plus ouvertes à l'anonyme par défaut.
alter default privileges in schema public revoke execute on functions from anon;
