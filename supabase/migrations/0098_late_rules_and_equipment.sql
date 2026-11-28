-- M3ak — règles de retard (3 modes) et équipements gérés par le propriétaire (liste, prix, prix de la clé par véhicule, valeurs par défaut).
--
-- Rien d'existant n'est supprimé. Tout ce qui est chiffré reste réservé au propriétaire et au responsable ; l'employé ne reçoit que la LISTE
-- des équipements à contrôler (noms), jamais un prix (`list_inspection_equipment`).
--   * retard : « à l'heure », « prolongation » ou « ne pas facturer » (colonnes de `agency_inspection_settings`) ;
--   * les agences existantes reçoivent une ligne de réglages qui reproduit leur comportement d'avant (tolérance 15 min, 50 MAD/h, sans plafond) ;
--   * une alerte « Retour dans 2 h : proposer une prolongation » pour les agences en mode « prolongation » ;
--   * les prix sont copiés dans la retenue au moment du calcul.

-- ------------------------------------------------------------------ 1. règles de retard
alter table public.agency_inspection_settings
  add column if not exists late_mode text not null default 'hourly' check (late_mode in ('hourly', 'extend', 'none')),
  add column if not exists late_cap_to_day boolean not null default true,
  add column if not exists late_extension_prorata boolean not null default false;

-- Agences existantes (sans réglages) : le comportement d'AVANT (retard proposé à l'heure, tolérance de 15 min, 50 MAD par heure, sans plafond).
insert into public.agency_inspection_settings (agency_id, late_tolerance_minutes, late_fee_per_hour, late_cap_to_day, late_mode)
select a.id, 15, 50, false, 'hourly' from public.agencies a
where not exists (select 1 from public.agency_inspection_settings s where s.agency_id = a.id);

alter table public.deposit_settlement_lines drop constraint if exists deposit_settlement_lines_kind_check;
alter table public.deposit_settlement_lines add constraint deposit_settlement_lines_kind_check
  check (kind in ('dommage', 'carburant', 'kilometres', 'retard', 'prolongation', 'equipement', 'nettoyage', 'tabac'));

-- ------------------------------------------------------------------ 2. équipements de l'agence
create table if not exists public.agency_equipment (
  id uuid primary key default gen_random_uuid(),
  agency_id uuid not null references public.agencies (id) on delete cascade,
  key text not null check (key ~ '^[a-z0-9_]{2,40}$'),
  -- NULL pour les équipements par défaut (nom traduit par l'application) ; le texte du propriétaire pour un équipement ajouté.
  label text check (label is null or length(btrim(label)) between 2 and 60),
  category text not null check (category in ('securite', 'roue_outillage', 'cles_papiers', 'interieur', 'accessoires_loues', 'autre')),
  price numeric(10, 2) not null default 0 check (price >= 0),
  active boolean not null default true,
  essential boolean not null default false,
  is_default boolean not null default false,
  sort int not null default 100,
  unique (agency_id, key)
);
create table if not exists public.vehicle_equipment_prices (
  vehicle_id uuid not null references public.vehicles (id) on delete cascade,
  agency_id uuid not null references public.agencies (id) on delete cascade,
  equipment_key text not null check (equipment_key = 'cle_telecommande'),
  amount numeric(10, 2) not null check (amount >= 0),
  primary key (vehicle_id, equipment_key)
);
alter table public.agency_equipment enable row level security;
alter table public.vehicle_equipment_prices enable row level security;
drop policy if exists "agency_equipment_manager_all" on public.agency_equipment;
create policy "agency_equipment_manager_all" on public.agency_equipment for all using (public.is_agency_manager(agency_id)) with check (public.is_agency_manager(agency_id));
drop policy if exists "vehicle_equipment_prices_manager_all" on public.vehicle_equipment_prices;
create policy "vehicle_equipment_prices_manager_all" on public.vehicle_equipment_prices for all using (public.is_agency_manager(agency_id)) with check (public.is_agency_manager(agency_id));

-- Valeurs par défaut (clé, catégorie, prix, essentiel, ordre).
create or replace function public.default_equipment()
returns table (key text, category text, price numeric, essential boolean, sort int)
language sql
immutable
as $$
  select * from (values
    ('triangle', 'securite', 100, true, 10), ('gilet', 'securite', 50, true, 11), ('extincteur', 'securite', 250, true, 12), ('trousse_secours', 'securite', 120, false, 13),
    ('roue_secours', 'roue_outillage', 1200, true, 20), ('cric', 'roue_outillage', 300, true, 21), ('cle_demonte_roue', 'roue_outillage', 120, true, 22), ('kit_anticrevaison', 'roue_outillage', 200, false, 23),
    ('cle_telecommande', 'cles_papiers', 1200, true, 30), ('carte_grise', 'cles_papiers', 500, true, 31), ('attestation_assurance', 'cles_papiers', 200, false, 32),
    ('tapis_sol', 'interieur', 250, false, 40), ('cache_bagages', 'interieur', 500, false, 41), ('enjoliveur', 'interieur', 150, false, 42),
    ('siege_bebe', 'accessoires_loues', 1200, false, 50), ('rehausseur', 'accessoires_loues', 350, false, 51), ('gps', 'accessoires_loues', 1200, false, 52), ('chargeur_cable', 'accessoires_loues', 80, false, 53)
  ) as v(key, category, price, essential, sort);
$$;

-- Crée la liste par défaut si elle n'existe pas encore (ne remplace JAMAIS une valeur déjà modifiée par le propriétaire).
create or replace function public.seed_agency_equipment(p_agency_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.agency_equipment (agency_id, key, category, price, essential, is_default, sort)
  select p_agency_id, d.key, d.category, d.price, d.essential, true, d.sort from public.default_equipment() d
  on conflict (agency_id, key) do nothing;
end;
$$;
revoke all on function public.seed_agency_equipment(uuid) from public, anon, authenticated;

create or replace function public.ensure_agency_equipment(p_agency_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_agency_manager(p_agency_id) then raise exception 'not_allowed'; end if;
  perform public.seed_agency_equipment(p_agency_id);
end;
$$;
revoke all on function public.ensure_agency_equipment(uuid) from public, anon;
grant execute on function public.ensure_agency_equipment(uuid) to authenticated;

-- « Remettre les valeurs par défaut » : prix, activation et ordre des équipements par défaut ; les équipements ajoutés sont désactivés (jamais supprimés :
-- les inspections passées y font référence).
create or replace function public.reset_agency_equipment(p_agency_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_agency_manager(p_agency_id) then raise exception 'not_allowed'; end if;
  perform public.seed_agency_equipment(p_agency_id);
  update public.agency_equipment e set price = d.price, essential = d.essential, sort = d.sort, category = d.category, active = true
    from public.default_equipment() d where e.agency_id = p_agency_id and e.key = d.key;
  update public.agency_equipment set active = false where agency_id = p_agency_id and not is_default;
  delete from public.vehicle_equipment_prices where agency_id = p_agency_id;
end;
$$;
revoke all on function public.reset_agency_equipment(uuid) from public, anon;
grant execute on function public.reset_agency_equipment(uuid) to authenticated;

create or replace function public.add_agency_equipment(p_agency_id uuid, p_label text, p_price numeric)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_key text := 'perso_' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 8);
begin
  if not public.is_agency_manager(p_agency_id) then raise exception 'not_allowed'; end if;
  if length(btrim(coalesce(p_label, ''))) < 2 then raise exception 'label_required'; end if;
  if p_price is null or p_price < 0 then raise exception 'amount_invalid'; end if;
  perform public.seed_agency_equipment(p_agency_id);
  insert into public.agency_equipment (agency_id, key, label, category, price, essential, is_default, sort)
  values (p_agency_id, v_key, btrim(p_label), 'autre', p_price, true, false, 200);
  return v_key;
end;
$$;
revoke all on function public.add_agency_equipment(uuid, text, numeric) from public, anon;
grant execute on function public.add_agency_equipment(uuid, text, numeric) to authenticated;

-- Barème des dommages : remettre les valeurs par défaut.
create or replace function public.reset_damage_prices(p_agency_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_agency_manager(p_agency_id) then raise exception 'not_allowed'; end if;
  delete from public.damage_price_grid where agency_id = p_agency_id;
  perform public.ensure_inspection_pricing(p_agency_id);
end;
$$;
revoke all on function public.reset_damage_prices(uuid) from public, anon;
grant execute on function public.reset_damage_prices(uuid) to authenticated;

-- Ce que l'inspection affiche : les NOMS des équipements à contrôler, JAMAIS un prix. Accessible à tous les membres de l'agence.
-- (Les accessoires loués dans la réservation s'ajouteront à cette liste quand la réservation les enregistrera.)
create or replace function public.list_inspection_equipment(p_agency_id uuid)
returns table (key text, label text, category text, sort int)
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_agency_member(p_agency_id) then raise exception 'forbidden'; end if;
  perform public.seed_agency_equipment(p_agency_id);
  return query select e.key, e.label, e.category, e.sort from public.agency_equipment e
    where e.agency_id = p_agency_id and e.active and e.essential order by e.sort, e.key;
end;
$$;
revoke all on function public.list_inspection_equipment(uuid) from public, anon;
grant execute on function public.list_inspection_equipment(uuid) to authenticated;

-- ------------------------------------------------------------------ 3. calcul de la retenue : règles de retard et prix des équipements
create or replace function public.compute_deposit_settlement(p_rental_id uuid, p_reset boolean default false)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_rental public.rentals%rowtype;
  v_ret public.inspections%rowtype;
  v_dep public.inspections%rowtype;
  v_set public.agency_inspection_settings%rowtype;
  v_deposit public.deposits%rowtype;
  v_sid uuid;
  v_uncertain boolean;
  v_f record;
  v_amount numeric(10, 2);
  v_dep_pct numeric;
  v_ret_pct numeric;
  v_litres numeric;
  v_minutes int;
  v_hours int;
  k text;
  v_rank_ret int;
  v_rank_dep int;
  v_daily numeric;
  v_days int;
  v_rem int;
  v_cost numeric;
  v_item public.agency_equipment%rowtype;
begin
  select * into v_rental from public.rentals where id = p_rental_id;
  if not found then raise exception 'rental_not_found'; end if;
  if not public.is_agency_manager(v_rental.agency_id) then raise exception 'not_allowed'; end if;

  select id into v_sid from public.deposit_settlements where rental_id = p_rental_id;
  if v_sid is not null and not p_reset then return v_sid; end if;

  select * into v_ret from public.inspections where rental_id = p_rental_id and type::text = 'retour' and version = 2 order by created_at desc limit 1;
  if not found then raise exception 'return_inspection_required'; end if;
  select * into v_dep from public.inspections where rental_id = p_rental_id and type::text in ('depart', 'reference') order by created_at desc limit 1;
  select * into v_deposit from public.deposits where rental_id = p_rental_id;

  perform public.ensure_inspection_pricing(v_rental.agency_id);
  perform public.seed_agency_equipment(v_rental.agency_id);
  select * into v_set from public.agency_inspection_settings where agency_id = v_rental.agency_id;

  -- Sans inspection de départ réelle, on ne peut pas PROUVER qu'un dommage vient de ce client : lignes désactivées par défaut.
  v_uncertain := not found or v_dep.id is null or v_dep.skipped;

  if v_sid is null then
    insert into public.deposit_settlements (agency_id, rental_id, deposit_id, departure_missing)
    values (v_rental.agency_id, p_rental_id, v_deposit.id, v_uncertain) returning id into v_sid;
  else
    delete from public.deposit_settlement_lines where settlement_id = v_sid;
    update public.deposit_settlements set deposit_id = v_deposit.id, departure_missing = v_uncertain where id = v_sid;
  end if;

  -- 1. dommages NOUVEAUX confirmés par une personne (jamais une détection de l'IA non décidée)
  if not v_ret.skipped then
    for v_f in select id, zone, type, gravite from public.inspection_findings
                where inspection_id = v_ret.id and decision = 'confirme' and matches_damage_id is null order by created_at loop
      select amount into v_amount from public.damage_price_grid
       where agency_id = v_rental.agency_id and category = public.damage_category(v_f.zone, v_f.type) and severity = v_f.gravite;
      insert into public.deposit_settlement_lines (settlement_id, agency_id, kind, label, basis, finding_id, amount, enabled, uncertain)
      values (v_sid, v_rental.agency_id, 'dommage', v_f.zone || ':' || v_f.type || ':' || v_f.gravite,
              'grid:' || public.damage_category(v_f.zone, v_f.type) || ':' || v_f.gravite, v_f.id, coalesce(v_amount, 0), not v_uncertain, v_uncertain);
    end loop;
  end if;

  -- 2. carburant manquant
  v_dep_pct := coalesce(v_dep.fuel_eighths * 12.5, v_rental.carburant_depart);
  v_ret_pct := v_ret.fuel_eighths * 12.5;
  if v_dep_pct is not null and v_ret_pct is not null and v_ret_pct < v_dep_pct then
    v_litres := round(((v_dep_pct - v_ret_pct) / 100.0 * v_set.default_tank_litres)::numeric, 1);
    insert into public.deposit_settlement_lines (settlement_id, agency_id, kind, label, basis, amount)
    values (v_sid, v_rental.agency_id, 'carburant', '', 'fuel:' || v_litres || ':' || v_set.fuel_price_per_litre, round(v_litres * v_set.fuel_price_per_litre, 2));
  end if;

  -- 3. retard, selon la règle de l'agence : « à l'heure » (plafonné au prix d'une journée, au-delà de 24 h des journées au tarif du véhicule),
  --    « prolongation » (jour entier dès la première heure, ou au prorata), ou « ne pas facturer » (seulement noté dans le dossier).
  v_minutes := floor(extract(epoch from (v_ret.started_at - v_rental.date_fin_prevue)) / 60);
  if v_minutes > v_set.late_tolerance_minutes and v_set.late_mode <> 'none' then
    v_daily := coalesce(v_rental.prix_jour_applique, (select prix_jour from public.vehicles where id = v_rental.vehicle_id), 0);
    if v_set.late_mode = 'hourly' then
      v_hours := ceil(v_minutes / 60.0);
      v_days := v_hours / 24;
      v_rem := v_hours - v_days * 24;
      v_cost := v_rem * v_set.late_fee_per_hour;
      if v_set.late_cap_to_day then v_cost := least(v_cost, v_daily); end if;
      insert into public.deposit_settlement_lines (settlement_id, agency_id, kind, label, basis, amount)
      values (v_sid, v_rental.agency_id, 'retard', '',
              'late:hourly:' || v_minutes || ':' || v_set.late_tolerance_minutes || ':' || v_set.late_fee_per_hour || ':' || (case when v_set.late_cap_to_day then 1 else 0 end) || ':' || v_days || ':' || v_rem || ':' || v_daily,
              round(v_days * v_daily + v_cost, 2));
    else
      v_cost := case when v_set.late_extension_prorata then round(v_daily * v_minutes / 1440.0, 2) else ceil(v_minutes / 1440.0) * v_daily end;
      insert into public.deposit_settlement_lines (settlement_id, agency_id, kind, label, basis, amount)
      values (v_sid, v_rental.agency_id, 'prolongation', '',
              'extend:' || (case when v_set.late_extension_prorata then round(v_minutes / 1440.0, 2) else ceil(v_minutes / 1440.0) end) || ':' || v_daily || ':' || (case when v_set.late_extension_prorata then 1 else 0 end) || ':' || v_minutes,
              v_cost);
    end if;
  end if;

  -- 4. équipements présents au départ et manquants au retour
  if v_dep.id is not null and v_dep.equipment is not null and v_ret.equipment is not null then
    for k in select key from jsonb_object_keys(v_ret.equipment) as key loop
      if v_ret.equipment ->> k = 'missing' and v_dep.equipment ->> k = 'present' then
        -- Le prix est COPIÉ ici : changer un prix plus tard ne modifie jamais une retenue déjà calculée. La clé a un prix par véhicule, prioritaire.
        select * into v_item from public.agency_equipment where agency_id = v_rental.agency_id and key = k;
        v_amount := null;
        if k = 'cle_telecommande' then
          select amount into v_amount from public.vehicle_equipment_prices where vehicle_id = v_rental.vehicle_id and equipment_key = k;
        end if;
        insert into public.deposit_settlement_lines (settlement_id, agency_id, kind, label, basis, amount)
        values (v_sid, v_rental.agency_id, 'equipement', coalesce(v_item.label, k), 'equipment:' || k, coalesce(v_amount, v_item.price, 0));
      end if;
    end loop;
  end if;

  -- 5. nettoyage (plus sale qu'au départ) et odeur de tabac (absente au départ)
  v_rank_ret := case v_ret.cleanliness_interior when 'tres_sale' then 2 when 'sale' then 1 else 0 end;
  v_rank_dep := case v_dep.cleanliness_interior when 'tres_sale' then 2 when 'sale' then 1 else 0 end;
  if v_rank_ret > v_rank_dep then
    insert into public.deposit_settlement_lines (settlement_id, agency_id, kind, label, basis, amount)
    values (v_sid, v_rental.agency_id, 'nettoyage', v_ret.cleanliness_interior, 'clean:' || v_ret.cleanliness_interior,
            case v_ret.cleanliness_interior when 'tres_sale' then v_set.cleaning_very_dirty else v_set.cleaning_dirty end);
  end if;
  if coalesce(v_ret.smoke_odor, false) and not coalesce(v_dep.smoke_odor, false) then
    insert into public.deposit_settlement_lines (settlement_id, agency_id, kind, label, basis, amount)
    values (v_sid, v_rental.agency_id, 'tabac', '', 'tobacco', v_set.tobacco_odor);
  end if;

  perform public.recalc_settlement(v_sid);
  return v_sid;
end;
$$;
revoke all on function public.compute_deposit_settlement(uuid, boolean) from public, anon;
grant execute on function public.compute_deposit_settlement(uuid, boolean) to authenticated;

-- ------------------------------------------------------------------ 4. alerte « Retour dans 2 h : proposer une prolongation » (agences en mode « prolongation »)
create or replace function public.generate_extension_offers(p_now timestamptz default now())
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  r record;
begin
  for r in
    select rt.id, rt.agency_id, rt.branch_retour_id, rt.date_fin_prevue, v.branch_id as vehicle_branch
    from public.rentals rt
    join public.vehicles v on v.id = rt.vehicle_id
    join public.agency_inspection_settings s on s.agency_id = rt.agency_id and s.late_mode = 'extend'
    where rt.statut::text = 'en_cours' and rt.date_fin_prevue > p_now and rt.date_fin_prevue <= p_now + interval '2 hours'
  loop
    perform public.notify_agency(r.agency_id, 'return_extend_offer', 'reminder', 'warning',
      public.notification_rental_context(r.id) || jsonb_build_object('hours', 2),
      array[coalesce(r.branch_retour_id, r.vehicle_branch)], 'all', 'rental', r.id, 'return_extend_offer:' || r.id::text);
  end loop;
end;
$$;
revoke all on function public.generate_extension_offers(timestamptz) from public, anon, authenticated;

do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    begin
      create extension if not exists pg_cron;
      perform cron.unschedule('m3ak_extension_offers') from cron.job where jobname = 'm3ak_extension_offers';
      perform cron.schedule('m3ak_extension_offers', '*/15 * * * *', 'select public.generate_extension_offers()');
    exception when others then
      raise notice 'pg_cron non activé (%) : activez l''extension puis rejouez cette migration', sqlerrm;
    end;
  else
    raise notice 'pg_cron indisponible : l''alerte de prolongation ne sera pas envoyée automatiquement';
  end if;
end $$;
