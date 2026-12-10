-- M3ak — qui voit et qui modifie les montants (décidé par le propriétaire) + statut d'une location calculé côté serveur.
--
--  * 4 réglages dans agency_departure_policies : responsables / employés × voir / modifier. « Modifier » suppose « voir » (contrainte).
--    Le propriétaire voit et modifie toujours tout. Par défaut : responsables oui/oui, employés non/non.
--  * can_see_amounts(agency) et can_edit_amounts(agency) : LES deux seules fonctions qui lisent rôle + réglages. Tout le reste (vues, fonctions SQL, fonctions edge) les appelle.
--  * set_amount_permissions : réservée au propriétaire, écrit une trace d'audit.
--  * rental_display_status : statut affiché (à venir, sur la route, retour aujourd'hui, en retard, à clôturer, terminée, annulée), calculé avec l'heure du serveur
--    (fuseau Africa/Casablanca). Le statut stocké ne change pas ; seul l'affichage est dérivé.

alter table public.agency_departure_policies
  add column if not exists managers_can_see_amounts boolean not null default true,
  add column if not exists managers_can_edit_amounts boolean not null default true,
  add column if not exists employees_can_see_amounts boolean not null default false,
  add column if not exists employees_can_edit_amounts boolean not null default false;

alter table public.agency_departure_policies drop constraint if exists amounts_edit_implies_see;
alter table public.agency_departure_policies add constraint amounts_edit_implies_see
  check ((not managers_can_edit_amounts or managers_can_see_amounts) and (not employees_can_edit_amounts or employees_can_see_amounts));

-- Valeurs par défaut d'une agence sans ligne de politique.
create or replace function public.get_departure_policy(p_agency_id uuid)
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
    v_policy.inspect_wheels := false;
    v_policy.inspect_interior := true;
    v_policy.managers_can_see_amounts := true;
    v_policy.managers_can_edit_amounts := true;
    v_policy.employees_can_see_amounts := false;
    v_policy.employees_can_edit_amounts := false;
  end if;
  return v_policy;
end;
$function$;

-- ------------------------------------------------------------------ les deux fonctions uniques
-- Version « pour un utilisateur donné » (notifications : on décide par destinataire). Usage interne, non exécutable par les utilisateurs.
create or replace function public.user_can_see_amounts(p_user_id uuid, p_agency_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce((
    select case m.role
      when 'owner' then true
      when 'manager' then coalesce((select p.managers_can_see_amounts from public.agency_departure_policies p where p.agency_id = p_agency_id), true)
      when 'employee' then coalesce((select p.employees_can_see_amounts from public.agency_departure_policies p where p.agency_id = p_agency_id), false)
      else false end
    from public.agency_members m where m.agency_id = p_agency_id and m.user_id = p_user_id limit 1), false);
$$;
revoke all on function public.user_can_see_amounts(uuid, uuid) from public, anon, authenticated;

create or replace function public.can_see_amounts(p_agency_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(public.agency_has_access(p_agency_id) and public.user_can_see_amounts(auth.uid(), p_agency_id), false);
$$;

create or replace function public.can_edit_amounts(p_agency_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(case public.agency_role_of(p_agency_id)
    when 'owner' then true
    when 'manager' then coalesce((select p.managers_can_see_amounts and p.managers_can_edit_amounts from public.agency_departure_policies p where p.agency_id = p_agency_id), true)
    when 'employee' then coalesce((select p.employees_can_see_amounts and p.employees_can_edit_amounts from public.agency_departure_policies p where p.agency_id = p_agency_id), false)
    else false end, false);
$$;
revoke all on function public.can_see_amounts(uuid), public.can_edit_amounts(uuid) from public, anon;
grant execute on function public.can_see_amounts(uuid), public.can_edit_amounts(uuid) to authenticated, service_role;

-- ------------------------------------------------------------------ réglage (propriétaire seulement)
create or replace function public.set_amount_permissions(p_agency_id uuid, p_role text, p_see boolean, p_edit boolean)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_see boolean := coalesce(p_see, false);
  v_edit boolean := coalesce(p_edit, false) and coalesce(p_see, false);
begin
  if public.agency_role_of(p_agency_id) is distinct from 'owner' then raise exception 'not_allowed'; end if;
  if p_role not in ('manager', 'employee') then raise exception 'invalid_role'; end if;
  insert into public.agency_departure_policies select (public.get_departure_policy(p_agency_id)).* on conflict (agency_id) do nothing;
  if p_role = 'manager' then
    update public.agency_departure_policies set managers_can_see_amounts = v_see, managers_can_edit_amounts = v_edit, updated_by = auth.uid(), updated_at = now() where agency_id = p_agency_id;
  else
    update public.agency_departure_policies set employees_can_see_amounts = v_see, employees_can_edit_amounts = v_edit, updated_by = auth.uid(), updated_at = now() where agency_id = p_agency_id;
  end if;
  perform public.audit_event(p_agency_id, 'amount_permissions', 'réglage', jsonb_build_object('role', p_role, 'see', v_see, 'edit', v_edit));
end;
$$;
revoke all on function public.set_amount_permissions(uuid, text, boolean, boolean) from public, anon;
grant execute on function public.set_amount_permissions(uuid, text, boolean, boolean) to authenticated;

-- ------------------------------------------------------------------ statut affiché d'une location
-- Valeurs : a_venir, sur_la_route, retour_aujourdhui, en_retard, a_cloturer, terminee, annulee.
--  * « en cours » stocké mais retour prévu dépassé → en_retard (la liste affichait « En cours » pour toujours).
--  * « en cours » stocké mais le jour de début prévu n'est pas encore arrivé (départ enregistré en avance, ou sans date de départ réelle) → a_venir.
--  * « terminée » stockée (retour fait) mais le dossier n'est pas clôturé → a_cloturer. Dossier non clôturé = retenue pas validée, OU caution pas rendue,
--    OU il reste un montant à encaisser (p_closure_pending, calculé par rentals_v). Les trois réglés → terminee.
create or replace function public.rental_display_status(
  p_statut text, p_debut timestamptz, p_fin timestamptz, p_depart_reel timestamptz, p_closure_pending boolean, p_now timestamptz default now()
) returns text
language sql
immutable
as $$
  select case
    when p_statut = 'annulee' then 'annulee'
    when p_statut = 'terminee' then case when coalesce(p_closure_pending, false) then 'a_cloturer' else 'terminee' end
    when p_statut = 'en_cours' then case
      when p_depart_reel is null or (p_debut at time zone 'Africa/Casablanca')::date > (p_now at time zone 'Africa/Casablanca')::date then 'a_venir'
      when p_fin < p_now then 'en_retard'
      when (p_fin at time zone 'Africa/Casablanca')::date = (p_now at time zone 'Africa/Casablanca')::date then 'retour_aujourdhui'
      else 'sur_la_route' end
    else 'a_venir'
  end;
$$;
revoke all on function public.rental_display_status(text, timestamptz, timestamptz, timestamptz, boolean, timestamptz) from public, anon;
grant execute on function public.rental_display_status(text, timestamptz, timestamptz, timestamptz, boolean, timestamptz) to authenticated, service_role;
