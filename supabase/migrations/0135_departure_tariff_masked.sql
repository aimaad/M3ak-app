-- 0135 : le barème de dommages du départ suit la règle des retenues.
-- Montants visibles si can_see_amounts OU can_validate_settlement, sinon null (le barème figé reste enregistré côté serveur et sert à la retenue).
-- damage_amount_for reste INTERNE (aucun droit d'exécution pour les utilisateurs) : il ne sert qu'au calcul de la retenue, déjà réservé à ceux qui la valident.

create or replace function public.get_departure_tariff(p_rental_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_rental public.rentals%rowtype;
  v_snap public.departure_tariffs%rowtype;
  v_cat text;
  v_coef numeric;
  v_rows jsonb;
  v_visible boolean;
begin
  select * into v_rental from public.rentals where id = p_rental_id;
  if not found or not public.is_agency_member(v_rental.agency_id) then raise exception 'forbidden'; end if;
  v_visible := public.can_see_amounts(v_rental.agency_id) or public.can_validate_settlement(v_rental.agency_id);
  select * into v_snap from public.departure_tariffs where rental_id = p_rental_id;
  if not found or v_snap.locked_at is null then
    perform public.seed_category_coefficients(v_rental.agency_id);
    perform public.seed_damage_tariff(v_rental.agency_id);
    select categorie::text into v_cat from public.vehicles where id = v_rental.vehicle_id;
    select coalesce((select coefficient from public.agency_category_coefficients where agency_id = v_rental.agency_id and car_category::text = v_cat), 1) into v_coef;
    select coalesce(jsonb_agg(jsonb_build_object('zone_group', zone_group, 'family', family, 'severity', severity, 'amount', amount) order by zone_group, family, severity), '[]'::jsonb)
      into v_rows from public.damage_tariff where agency_id = v_rental.agency_id;
    insert into public.departure_tariffs (rental_id, agency_id, vehicle_category, coefficient, rows, sha256)
    values (p_rental_id, v_rental.agency_id, v_cat, v_coef, v_rows, encode(extensions.digest(convert_to(v_rows::text || ':' || v_coef::text, 'UTF8'), 'sha256'), 'hex'))
    on conflict (rental_id) do update set vehicle_category = excluded.vehicle_category, coefficient = excluded.coefficient, rows = excluded.rows, sha256 = excluded.sha256, taken_at = now()
      where public.departure_tariffs.locked_at is null;
    select * into v_snap from public.departure_tariffs where rental_id = p_rental_id;
  end if;
  return jsonb_build_object(
    'category', v_snap.vehicle_category, 'coefficient', case when v_visible then v_snap.coefficient end, 'sha256', v_snap.sha256, 'locked', v_snap.locked_at is not null, 'visible', v_visible,
    'rows', (select coalesce(jsonb_agg(jsonb_build_object('zone_group', e ->> 'zone_group', 'family', e ->> 'family', 'severity', e ->> 'severity',
                       'base', case when v_visible then (e ->> 'amount')::numeric end, 'amount', case when v_visible then public.round50((e ->> 'amount')::numeric * v_snap.coefficient) end) order by e ->> 'zone_group', e ->> 'family', e ->> 'severity'), '[]'::jsonb)
               from jsonb_array_elements(v_snap.rows) e));
end;
$$;
revoke all on function public.get_departure_tariff(uuid) from public, anon;
grant execute on function public.get_departure_tariff(uuid) to authenticated;

-- ------------------------------------------------------------------ « Équipements et barème » ouvert à qui a le droit de modifier les montants
-- Lecture : propriétaire/responsable (comme avant) OU toute personne qui peut voir les montants (les montants restent masqués par les vues pour les autres).
-- Modification : can_edit_amounts (le propriétaire l'a toujours ; responsable et employé seulement si le réglage le permet).
create or replace function public.can_view_tariff_settings(p_agency_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(public.is_agency_manager(p_agency_id) or public.can_see_amounts(p_agency_id), false);
$$;
revoke all on function public.can_view_tariff_settings(uuid) from public, anon;
grant execute on function public.can_view_tariff_settings(uuid) to authenticated, service_role;

-- Les vues de lecture laissent passer ces personnes (colonnes de montant toujours null si can_see_amounts est faux).
create or replace view public.agency_equipment_v with (security_barrier = true) as
select e.id, e.agency_id, e.key, e.label, e.category, e.active, e.essential, e.is_default, e.sort, e.rentable, e.stock,
  public.can_see_amounts(e.agency_id) as amounts_visible,
  case when public.can_see_amounts(e.agency_id) then e.price end as price,
  case when public.can_see_amounts(e.agency_id) then e.daily_price end as daily_price
from public.agency_equipment e
where public.can_view_tariff_settings(e.agency_id);

create or replace view public.vehicle_equipment_prices_v with (security_barrier = true) as
select p.vehicle_id, p.agency_id, p.equipment_key,
  public.can_see_amounts(p.agency_id) as amounts_visible,
  case when public.can_see_amounts(p.agency_id) then p.amount end as amount
from public.vehicle_equipment_prices p
where public.can_view_tariff_settings(p.agency_id);

create or replace view public.damage_tariff_v with (security_barrier = true) as
select d.agency_id, d.zone_group, d.family, d.severity, d.updated_at,
  public.can_see_amounts(d.agency_id) as amounts_visible,
  case when public.can_see_amounts(d.agency_id) then d.amount end as amount
from public.damage_tariff d
where public.can_view_tariff_settings(d.agency_id);

create or replace view public.agency_category_coefficients_v with (security_barrier = true) as
select c.agency_id, c.car_category,
  public.can_see_amounts(c.agency_id) as amounts_visible,
  case when public.can_see_amounts(c.agency_id) then c.coefficient end as coefficient
from public.agency_category_coefficients c
where public.can_view_tariff_settings(c.agency_id);
revoke all on public.agency_equipment_v, public.vehicle_equipment_prices_v, public.damage_tariff_v, public.agency_category_coefficients_v from public, anon;
grant select on public.agency_equipment_v, public.vehicle_equipment_prices_v, public.damage_tariff_v, public.agency_category_coefficients_v to authenticated;

-- Écriture directe (prix d'un équipement, d'une clé, d'une case du barème, coefficient) : en plus des responsables, ceux qui peuvent modifier les montants.
-- Les déclencheurs de garde (0130) exigent déjà can_edit_amounts pour toute colonne de montant.
drop policy if exists "agency_equipment_amount_editors" on public.agency_equipment;
create policy "agency_equipment_amount_editors" on public.agency_equipment for all
  using (public.is_agency_member(agency_id) and public.can_edit_amounts(agency_id)) with check (public.is_agency_member(agency_id) and public.can_edit_amounts(agency_id));
drop policy if exists "vehicle_equipment_prices_amount_editors" on public.vehicle_equipment_prices;
create policy "vehicle_equipment_prices_amount_editors" on public.vehicle_equipment_prices for all
  using (public.is_agency_member(agency_id) and public.can_edit_amounts(agency_id)) with check (public.is_agency_member(agency_id) and public.can_edit_amounts(agency_id));
drop policy if exists "damage_tariff_amount_editors" on public.damage_tariff;
create policy "damage_tariff_amount_editors" on public.damage_tariff for all
  using (public.is_agency_member(agency_id) and public.can_edit_amounts(agency_id)) with check (public.is_agency_member(agency_id) and public.can_edit_amounts(agency_id));
drop policy if exists "agency_category_coefficients_amount_editors" on public.agency_category_coefficients;
create policy "agency_category_coefficients_amount_editors" on public.agency_category_coefficients for all
  using (public.is_agency_member(agency_id) and public.can_edit_amounts(agency_id)) with check (public.is_agency_member(agency_id) and public.can_edit_amounts(agency_id));
drop policy if exists "damage_tariff_history_viewers" on public.damage_tariff_history;
create policy "damage_tariff_history_viewers" on public.damage_tariff_history for select using (public.is_agency_member(agency_id) and public.can_view_tariff_settings(agency_id));

-- Les fonctions serveur de l'écran vérifiaient « responsable » : elles acceptent maintenant aussi ceux qui voient/modifient les montants.
-- (Les cinq fonctions qui modifient exigent en plus can_edit_amounts dans leur enveloppe, voir 0133.)
do $$
declare
  f text;
  v_def text;
  v_new text;
begin
  foreach f in array array[
    'public.ensure_agency_equipment(uuid)', 'public.ensure_inspection_pricing(uuid)', 'public.reference_tariff_for_agency(uuid)',
    'public.reset_damage_prices_impl(uuid)', 'public.reset_agency_equipment_impl(uuid)', 'public.add_agency_equipment_impl(uuid,text,numeric)',
    'public.restore_previous_tariff_impl(uuid)', 'public.apply_reference_tariff_impl(uuid)'
  ] loop
    v_def := pg_get_functiondef(f::regprocedure);
    v_new := regexp_replace(v_def, '(public\.)?is_agency_manager\(p_agency_id\)', 'public.can_view_tariff_settings(p_agency_id)', 'g');
    v_new := regexp_replace(v_new, '(public\.)?agency_role_of\(p_agency_id\) is distinct from ''owner''', 'not public.can_view_tariff_settings(p_agency_id)', 'g');
    if v_new = v_def then raise exception 'rewrite_failed: %', f; end if;
    execute v_new;
  end loop;
end $$;

-- Les enveloppes d'écriture : seul can_edit_amounts compte (le propriétaire l'a toujours).
create or replace function public.reset_damage_prices(p_agency_id uuid) returns void language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null or not public.can_edit_amounts(p_agency_id) then raise exception 'amounts_edit_not_allowed'; end if;
  perform public.reset_damage_prices_impl(p_agency_id);
end $$;
create or replace function public.reset_agency_equipment(p_agency_id uuid) returns void language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null or not public.can_edit_amounts(p_agency_id) then raise exception 'amounts_edit_not_allowed'; end if;
  perform public.reset_agency_equipment_impl(p_agency_id);
end $$;
create or replace function public.add_agency_equipment(p_agency_id uuid, p_label text, p_price numeric) returns text language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null or not public.can_edit_amounts(p_agency_id) then raise exception 'amounts_edit_not_allowed'; end if;
  return public.add_agency_equipment_impl(p_agency_id, p_label, p_price);
end $$;
create or replace function public.restore_previous_tariff(p_agency_id uuid) returns integer language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null or not public.can_edit_amounts(p_agency_id) then raise exception 'amounts_edit_not_allowed'; end if;
  return public.restore_previous_tariff_impl(p_agency_id);
end $$;
create or replace function public.apply_reference_tariff(p_agency_id uuid) returns integer language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null or not public.can_edit_amounts(p_agency_id) then raise exception 'amounts_edit_not_allowed'; end if;
  return public.apply_reference_tariff_impl(p_agency_id);
end $$;
