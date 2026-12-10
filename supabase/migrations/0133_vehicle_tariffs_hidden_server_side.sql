-- M3ak — les TARIFS sont masqués côté serveur pour qui ne peut pas voir les montants (même principe que 0127 pour les locations).
--   * Véhicules (prix_jour, prix_semaine, prix_mois), équipements (price, daily_price), prix d'équipement par véhicule, tarifs de dommages,
--     coefficients de catégorie, pénalités et frais de l'inspection (carburant, retard, nettoyage, tabac) :
--     le droit de LECTURE de ces colonnes est retiré à `authenticated`. L'application lit les vues *_v : mêmes lignes que les tables
--     (mêmes règles d'accès), montants à NULL sauf si can_see_amounts(agence).
--   * rental_base_price (calcul du prix d'une location) devient SECURITY DEFINER et n'est plus appelable directement : seul le serveur calcule le prix.
--   * Les listes d'accessoires (prix) et les outils du chat lisent désormais selon can_see_amounts (et non plus « responsable »).
--   * La garde d'édition (0130) couvre aussi les frais de nettoyage / tabac.

-- ------------------------------------------------------------------ 1. prix de base : calcul réservé au serveur
create or replace function public.rental_base_price(p_vehicle_id uuid, p_start timestamptz, p_end timestamptz)
returns table(duree integer, jour numeric, sous_total numeric)
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_jour numeric;
  v_semaine numeric;
  v_mois numeric;
  v_duree int;
  v_total numeric;
  v_unites int;
  v_reste int;
begin
  select prix_jour, prix_semaine, prix_mois into v_jour, v_semaine, v_mois from public.vehicles where id = p_vehicle_id;
  v_duree := greatest(1, ceil(extract(epoch from (p_end - p_start)) / 86400.0))::int;
  if v_mois is not null and v_duree >= 28 then
    v_unites := v_duree / 28; v_reste := v_duree % 28; v_total := v_unites * v_mois + v_reste * v_jour;
  elsif v_semaine is not null and v_duree >= 7 then
    v_unites := v_duree / 7; v_reste := v_duree % 7; v_total := v_unites * v_semaine + v_reste * v_jour;
  else
    v_total := v_duree * v_jour;
  end if;
  return query select v_duree, v_jour, v_total;
end;
$$;
revoke all on function public.rental_base_price(uuid, timestamptz, timestamptz) from public, anon, authenticated;
grant execute on function public.rental_base_price(uuid, timestamptz, timestamptz) to service_role;

-- ------------------------------------------------------------------ 2. vues masquées
create or replace view public.vehicles_v with (security_barrier = true) as
select
  v.id, v.agency_id, v.branch_id, v.immatriculation, v.marque, v.modele, v.annee, v.carburant, v.kilometrage, v.statut, v.photo_url, v.created_at, v.updated_at,
  v.documents, v.categorie, v.couleur, v.nombre_places, v.transmission, v.niveau_carburant, v.description, v.photos, v.archived_at, v.vin, v.finition,
  v.date_mise_en_circulation, v.puissance_fiscale, v.statut_motif,
  public.can_see_amounts(v.agency_id) as amounts_visible,
  case when public.can_see_amounts(v.agency_id) then v.prix_jour end as prix_jour,
  case when public.can_see_amounts(v.agency_id) then v.prix_semaine end as prix_semaine,
  case when public.can_see_amounts(v.agency_id) then v.prix_mois end as prix_mois
from public.vehicles v
where public.can_access_vehicle_branch(v.agency_id, v.branch_id);

create or replace view public.agency_equipment_v with (security_barrier = true) as
select e.id, e.agency_id, e.key, e.label, e.category, e.active, e.essential, e.is_default, e.sort, e.rentable, e.stock,
  public.can_see_amounts(e.agency_id) as amounts_visible,
  case when public.can_see_amounts(e.agency_id) then e.price end as price,
  case when public.can_see_amounts(e.agency_id) then e.daily_price end as daily_price
from public.agency_equipment e
where public.is_agency_manager(e.agency_id);

create or replace view public.vehicle_equipment_prices_v with (security_barrier = true) as
select p.vehicle_id, p.agency_id, p.equipment_key,
  public.can_see_amounts(p.agency_id) as amounts_visible,
  case when public.can_see_amounts(p.agency_id) then p.amount end as amount
from public.vehicle_equipment_prices p
where public.is_agency_manager(p.agency_id);

create or replace view public.damage_tariff_v with (security_barrier = true) as
select d.agency_id, d.zone_group, d.family, d.severity, d.updated_at,
  public.can_see_amounts(d.agency_id) as amounts_visible,
  case when public.can_see_amounts(d.agency_id) then d.amount end as amount
from public.damage_tariff d
where public.is_agency_manager(d.agency_id);

create or replace view public.agency_inspection_settings_v with (security_barrier = true) as
select s.agency_id, s.late_tolerance_minutes, s.default_tank_litres, s.updated_by, s.updated_at, s.late_mode, s.late_cap_to_day, s.late_extension_prorata,
  public.can_see_amounts(s.agency_id) as amounts_visible,
  case when public.can_see_amounts(s.agency_id) then s.fuel_price_per_litre end as fuel_price_per_litre,
  case when public.can_see_amounts(s.agency_id) then s.cleaning_dirty end as cleaning_dirty,
  case when public.can_see_amounts(s.agency_id) then s.cleaning_very_dirty end as cleaning_very_dirty,
  case when public.can_see_amounts(s.agency_id) then s.tobacco_odor end as tobacco_odor,
  case when public.can_see_amounts(s.agency_id) then s.late_fee_per_hour end as late_fee_per_hour
from public.agency_inspection_settings s
where public.is_agency_manager(s.agency_id);

create or replace view public.agency_category_coefficients_v with (security_barrier = true) as
select c.agency_id, c.car_category,
  public.can_see_amounts(c.agency_id) as amounts_visible,
  case when public.can_see_amounts(c.agency_id) then c.coefficient end as coefficient
from public.agency_category_coefficients c
where public.is_agency_manager(c.agency_id);

revoke all on public.vehicles_v, public.agency_equipment_v, public.vehicle_equipment_prices_v, public.damage_tariff_v,
  public.agency_inspection_settings_v, public.agency_category_coefficients_v from public, anon;
grant select on public.vehicles_v, public.agency_equipment_v, public.vehicle_equipment_prices_v, public.damage_tariff_v,
  public.agency_inspection_settings_v, public.agency_category_coefficients_v to authenticated;

-- ------------------------------------------------------------------ 3. retrait du droit de lecture des colonnes de tarif
do $$
declare
  t record;
  v_cols text;
begin
  for t in
    select * from (values
      ('vehicles',                    array['prix_jour', 'prix_semaine', 'prix_mois']),
      ('agency_equipment',            array['price', 'daily_price']),
      ('vehicle_equipment_prices',    array['amount']),
      ('damage_tariff',               array['amount']),
      ('equipment_prices',            array['amount']),
      ('agency_inspection_settings',  array['fuel_price_per_litre', 'cleaning_dirty', 'cleaning_very_dirty', 'tobacco_odor', 'late_fee_per_hour']),
      ('agency_category_coefficients',array['coefficient'])
    ) as x(tbl, money)
  loop
    execute format('revoke select on public.%I from authenticated', t.tbl);
    select string_agg(quote_ident(column_name), ', ') into v_cols
    from information_schema.columns
    where table_schema = 'public' and table_name = t.tbl and column_name <> all (t.money);
    execute format('grant select (%s) on public.%I to authenticated', v_cols, t.tbl);
  end loop;
end $$;

-- ------------------------------------------------------------------ 4. garde d'édition : frais de nettoyage / tabac aussi
drop trigger if exists trg_guard_amount_columns on public.agency_inspection_settings;
drop trigger if exists trg_audit_amount_columns on public.agency_inspection_settings;
create trigger trg_guard_amount_columns before insert or update or delete on public.agency_inspection_settings
  for each row execute function public.guard_amount_columns('x', 'cols', 'late_fee_per_hour', 'fuel_price_per_litre', 'cleaning_dirty', 'cleaning_very_dirty', 'tobacco_odor');
create trigger trg_audit_amount_columns after insert or update or delete on public.agency_inspection_settings
  for each row execute function public.audit_amount_columns('x', 'x', 'late_fee_per_hour', 'fuel_price_per_litre', 'cleaning_dirty', 'cleaning_very_dirty', 'tobacco_odor');

-- ------------------------------------------------------------------ 5. fonctions qui renvoient des prix
create or replace function public.list_rentable_accessories(p_agency_id uuid, p_start timestamptz, p_end timestamptz, p_exclude_rental uuid default null)
returns table(key text, label text, daily_price numeric, available integer)
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if not public.is_agency_member(p_agency_id) then raise exception 'forbidden'; end if;
  perform public.seed_agency_equipment(p_agency_id);
  return query
    select e.key, e.label, case when public.can_see_amounts(p_agency_id) then e.daily_price end,
           public.accessory_available(p_agency_id, e.key, p_start, p_end, p_exclude_rental)
      from public.agency_equipment e where e.agency_id = p_agency_id and e.active and e.rentable order by e.sort, e.key;
end;
$$;

create or replace function public.list_rental_accessories(p_rental_id uuid)
returns table(key text, label text, quantity integer, unit_price numeric, line_total numeric)
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_agency uuid;
begin
  select agency_id into v_agency from public.rentals where id = p_rental_id;
  if v_agency is null or not public.is_agency_member(v_agency) then raise exception 'forbidden'; end if;
  return query
    select a.equipment_key, e.label, a.quantity,
           case when public.can_see_amounts(v_agency) then a.unit_price end, case when public.can_see_amounts(v_agency) then a.line_total end
      from public.rental_accessories a left join public.agency_equipment e on e.agency_id = a.agency_id and e.key = a.equipment_key
     where a.rental_id = p_rental_id order by e.sort, a.equipment_key;
end;
$$;

-- Outils du chat : lisent la vue (prix masqués selon can_see_amounts).
create or replace function public.chat_tool_fleet()
returns jsonb
language sql
stable
set search_path = public
as $$
  select jsonb_build_object(
    'total_vehicles', (select count(*) from public.vehicles_v),
    'by_status', coalesce((
      select jsonb_object_agg(s.statut, s.n)
      from (select v.statut::text as statut, count(*) as n from public.vehicles_v v group by v.statut) s
    ), '{}'::jsonb),
    'vehicles', coalesce((
      select jsonb_agg(row_to_json(t) order by t.vehicle)
      from (
        select trim(v.marque || ' ' || v.modele) as vehicle, v.immatriculation as plate, v.statut::text as status,
               v.kilometrage as km, v.prix_jour as daily_price
        from public.vehicles_v v
        order by trim(v.marque || ' ' || v.modele)
        limit 50
      ) t
    ), '[]'::jsonb)
  );
$$;

create or replace function public.chat_tool_available_vehicles(p_from timestamptz, p_to timestamptz)
returns jsonb
language sql
stable
set search_path = public
as $$
  select coalesce(jsonb_agg(row_to_json(t) order by t.vehicle), '[]'::jsonb)
  from (
    select v.id as vehicle_id, trim(v.marque || ' ' || v.modele) as vehicle, v.immatriculation as plate,
           v.prix_jour as price_per_day, b.nom as branch
    from public.vehicles_v v
    left join public.branches b on b.id = v.branch_id
    where v.archived_at is null
      and v.statut::text not in ('maintenance', 'indisponible', 'en_preparation')
      and not exists (
        select 1 from public.rentals r
        where r.vehicle_id = v.id and r.statut::text in ('reservee', 'confirmee', 'en_cours')
          and tstzrange(r.date_debut_prevue, r.date_fin_prevue, '[)') && tstzrange(coalesce(p_from, now()), coalesce(p_to, coalesce(p_from, now()) + interval '1 hour'), '[)')
      )
    order by 2
    limit 40
  ) t;
$$;
revoke all on function public.chat_tool_fleet(), public.chat_tool_available_vehicles(timestamptz, timestamptz), public.list_rentable_accessories(uuid, timestamptz, timestamptz, uuid), public.list_rental_accessories(uuid) from public, anon;
grant execute on function public.chat_tool_fleet(), public.chat_tool_available_vehicles(timestamptz, timestamptz), public.list_rentable_accessories(uuid, timestamptz, timestamptz, uuid), public.list_rental_accessories(uuid) to authenticated;

-- ------------------------------------------------------------------ 6. fonctions serveur qui modifient les barèmes / prix d'équipement
-- Elles gardent leur règle d'origine (responsable) ET exigent maintenant can_edit_amounts (l'originale est renommée, interne, non appelable).
alter function public.reset_damage_prices(uuid) rename to reset_damage_prices_impl;
alter function public.reset_agency_equipment(uuid) rename to reset_agency_equipment_impl;
alter function public.add_agency_equipment(uuid, text, numeric) rename to add_agency_equipment_impl;
alter function public.restore_previous_tariff(uuid) rename to restore_previous_tariff_impl;
alter function public.apply_reference_tariff(uuid) rename to apply_reference_tariff_impl;
revoke all on function public.reset_damage_prices_impl(uuid), public.reset_agency_equipment_impl(uuid), public.add_agency_equipment_impl(uuid, text, numeric),
  public.restore_previous_tariff_impl(uuid), public.apply_reference_tariff_impl(uuid) from public, anon, authenticated;

create or replace function public.reset_damage_prices(p_agency_id uuid) returns void language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null or not public.is_agency_manager(p_agency_id) then raise exception 'not_allowed'; end if;
  if not public.can_edit_amounts(p_agency_id) then raise exception 'amounts_edit_not_allowed'; end if;
  perform public.reset_damage_prices_impl(p_agency_id);
end $$;
create or replace function public.reset_agency_equipment(p_agency_id uuid) returns void language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null or not public.is_agency_manager(p_agency_id) then raise exception 'not_allowed'; end if;
  if not public.can_edit_amounts(p_agency_id) then raise exception 'amounts_edit_not_allowed'; end if;
  perform public.reset_agency_equipment_impl(p_agency_id);
end $$;
create or replace function public.add_agency_equipment(p_agency_id uuid, p_label text, p_price numeric) returns text language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null or not public.is_agency_manager(p_agency_id) then raise exception 'not_allowed'; end if;
  if not public.can_edit_amounts(p_agency_id) then raise exception 'amounts_edit_not_allowed'; end if;
  return public.add_agency_equipment_impl(p_agency_id, p_label, p_price);
end $$;
create or replace function public.restore_previous_tariff(p_agency_id uuid) returns integer language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null or not public.is_agency_manager(p_agency_id) then raise exception 'not_allowed'; end if;
  if not public.can_edit_amounts(p_agency_id) then raise exception 'amounts_edit_not_allowed'; end if;
  return public.restore_previous_tariff_impl(p_agency_id);
end $$;
create or replace function public.apply_reference_tariff(p_agency_id uuid) returns integer language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null or not public.is_agency_manager(p_agency_id) then raise exception 'not_allowed'; end if;
  if not public.can_edit_amounts(p_agency_id) then raise exception 'amounts_edit_not_allowed'; end if;
  return public.apply_reference_tariff_impl(p_agency_id);
end $$;
revoke all on function public.reset_damage_prices(uuid), public.reset_agency_equipment(uuid), public.add_agency_equipment(uuid, text, numeric),
  public.restore_previous_tariff(uuid), public.apply_reference_tariff(uuid) from public, anon;
grant execute on function public.reset_damage_prices(uuid), public.reset_agency_equipment(uuid), public.add_agency_equipment(uuid, text, numeric),
  public.restore_previous_tariff(uuid), public.apply_reference_tariff(uuid) to authenticated;
