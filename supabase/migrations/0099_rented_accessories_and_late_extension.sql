-- M3ak — accessoires loués (stock, prix par jour, prix calculé par le serveur) et prolongation réelle d'un retour en retard.
--
-- Rien d'existant n'est supprimé ni modifié (hors les nouvelles colonnes). Les prix restent réservés au propriétaire et au responsable :
-- un employé choisit les accessoires et leurs quantités, SANS voir un seul montant ; le serveur calcule et fige les prix.

-- ------------------------------------------------------------------ 1. accessoires : louable, prix par jour, stock
alter table public.agency_equipment
  add column if not exists rentable boolean not null default false,
  add column if not exists daily_price numeric(10, 2) not null default 0 check (daily_price >= 0),
  add column if not exists stock int check (stock is null or stock >= 0);   -- NULL = illimité

create or replace function public.default_rentable()
returns table (key text, daily_price numeric)
language sql
immutable
as $$
  select * from (values ('siege_bebe', 30), ('rehausseur', 20), ('gps', 40), ('chargeur_cable', 10)) as v(key, daily_price);
$$;

-- Les agences qui ont déjà leur liste reçoivent les valeurs de départ (uniquement sur les NOUVELLES colonnes, sans toucher aux prix de remplacement).
update public.agency_equipment e set rentable = true, daily_price = d.daily_price
  from public.default_rentable() d where e.key = d.key and e.is_default and not e.rentable and e.daily_price = 0;

create or replace function public.seed_agency_equipment(p_agency_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.agency_equipment (agency_id, key, category, price, essential, is_default, sort, rentable, daily_price)
  select p_agency_id, d.key, d.category, d.price, d.essential, true, d.sort, r.key is not null, coalesce(r.daily_price, 0)
    from public.default_equipment() d left join public.default_rentable() r on r.key = d.key
  on conflict (agency_id, key) do nothing;
end;
$$;
revoke all on function public.seed_agency_equipment(uuid) from public, anon, authenticated;

create or replace function public.reset_agency_equipment(p_agency_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_agency_manager(p_agency_id) then raise exception 'not_allowed'; end if;
  perform public.seed_agency_equipment(p_agency_id);
  update public.agency_equipment e set price = d.price, essential = d.essential, sort = d.sort, category = d.category, active = true,
         rentable = r.key is not null, daily_price = coalesce(r.daily_price, 0), stock = null
    from public.default_equipment() d left join public.default_rentable() r on r.key = d.key
   where e.agency_id = p_agency_id and e.key = d.key;
  update public.agency_equipment set active = false, rentable = false where agency_id = p_agency_id and not is_default;
  delete from public.vehicle_equipment_prices where agency_id = p_agency_id;
end;
$$;
revoke all on function public.reset_agency_equipment(uuid) from public, anon;
grant execute on function public.reset_agency_equipment(uuid) to authenticated;

-- ------------------------------------------------------------------ 2. prix de la location : accessoires inclus (calcul toujours serveur)
alter table public.rentals add column if not exists accessoires_total numeric(10, 2) not null default 0;

create or replace function public.rental_base_price(p_vehicle_id uuid, p_start timestamptz, p_end timestamptz)
returns table (duree int, jour numeric, sous_total numeric)
language plpgsql
stable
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

create or replace function public.compute_rental_price()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_base record;
  v_should_compute boolean;
begin
  if TG_OP = 'INSERT' then
    v_should_compute := true;
  else
    v_should_compute :=
      NEW.date_debut_prevue is distinct from OLD.date_debut_prevue
      or NEW.date_fin_prevue is distinct from OLD.date_fin_prevue
      or NEW.frais_supplementaires is distinct from OLD.frais_supplementaires
      or NEW.remise_montant is distinct from OLD.remise_montant
      or NEW.accessoires_total is distinct from OLD.accessoires_total;
  end if;
  if not v_should_compute then return NEW; end if;

  select * into v_base from public.rental_base_price(NEW.vehicle_id, NEW.date_debut_prevue, NEW.date_fin_prevue);
  NEW.duree_jours := v_base.duree;
  NEW.prix_jour_applique := round(v_base.sous_total / v_base.duree, 2);
  NEW.sous_total := round(v_base.sous_total, 2);
  NEW.prix_total := greatest(0, round(v_base.sous_total + coalesce(NEW.frais_supplementaires, 0) + coalesce(NEW.accessoires_total, 0) - coalesce(NEW.remise_montant, 0), 2));
  return NEW;
end;
$$;

-- Les mises à jour faites par le système (ajustement de prolongation) ne sont pas bloquées par la règle « employé : pas de remise ».
create or replace function public.guard_rental_employee_pricing()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_role public.agency_role;
begin
  if auth.uid() is null or coalesce(current_setting('m3ak.system', true), '') = '1' then return NEW; end if;
  v_role := public.agency_role_of(NEW.agency_id);
  if v_role is distinct from 'employee' then return NEW; end if;
  if TG_OP = 'INSERT' then
    if coalesce(NEW.remise_montant, 0) <> 0 or coalesce(NEW.frais_supplementaires, 0) <> 0
       or nullif(btrim(coalesce(NEW.remise_libelle, '')), '') is not null
       or nullif(btrim(coalesce(NEW.frais_libelle, '')), '') is not null then
      raise exception 'rental_pricing_manager_only';
    end if;
  elsif NEW.remise_montant is distinct from OLD.remise_montant
     or NEW.frais_supplementaires is distinct from OLD.frais_supplementaires
     or NEW.remise_libelle is distinct from OLD.remise_libelle
     or NEW.frais_libelle is distinct from OLD.frais_libelle then
    raise exception 'rental_pricing_manager_only';
  end if;
  return NEW;
end;
$$;

-- ------------------------------------------------------------------ 3. accessoires d'une location
create table if not exists public.rental_accessories (
  id uuid primary key default gen_random_uuid(),
  agency_id uuid not null references public.agencies (id) on delete cascade,
  rental_id uuid not null references public.rentals (id) on delete cascade,
  equipment_key text not null,
  quantity int not null check (quantity between 1 and 20),
  -- Posés par le SERVEUR au moment de l'ajout : le prix par jour est copié, jamais relu ensuite.
  unit_price numeric(10, 2) not null default 0,
  days int not null default 1,
  line_total numeric(10, 2) not null default 0,
  created_by uuid references auth.users (id),
  created_at timestamptz not null default now(),
  unique (rental_id, equipment_key)
);
alter table public.rental_accessories enable row level security;
drop policy if exists "rental_accessories_manager_all" on public.rental_accessories;
-- Lecture seule : les ajouts passent par set_rental_accessory(ies), qui fait calculer le prix par le serveur.
create policy "rental_accessories_manager_all" on public.rental_accessories for select using (public.is_agency_manager(agency_id));

-- Quantité encore disponible sur une période (NULL = stock illimité).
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
    from public.agency_equipment e where e.agency_id = p_agency_id and e.key = p_key;
$$;
revoke all on function public.accessory_available(uuid, text, timestamptz, timestamptz, uuid) from public, anon;

create or replace function public.rental_accessory_fill()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_rental public.rentals%rowtype;
  v_item public.agency_equipment%rowtype;
  v_avail int;
begin
  select * into v_rental from public.rentals where id = NEW.rental_id;
  if not found then raise exception 'rental_not_found'; end if;
  if v_rental.statut::text not in ('en_attente_confirmation', 'confirmee', 'reservee') then raise exception 'accessory_locked'; end if;
  select * into v_item from public.agency_equipment where agency_id = v_rental.agency_id and key = NEW.equipment_key;
  if not found or not v_item.rentable or not v_item.active then raise exception 'accessory_not_rentable'; end if;
  v_avail := public.accessory_available(v_rental.agency_id, NEW.equipment_key, v_rental.date_debut_prevue, v_rental.date_fin_prevue, NEW.rental_id);
  if v_avail is not null and NEW.quantity > v_avail then raise exception 'accessory_out_of_stock'; end if;
  NEW.agency_id := v_rental.agency_id;
  NEW.unit_price := v_item.daily_price;
  NEW.days := coalesce(v_rental.duree_jours, (select duree from public.rental_base_price(v_rental.vehicle_id, v_rental.date_debut_prevue, v_rental.date_fin_prevue)));
  NEW.line_total := round(NEW.quantity * NEW.unit_price * NEW.days, 2);
  NEW.created_by := coalesce(auth.uid(), NEW.created_by);
  return NEW;
end;
$$;
drop trigger if exists trg_rental_accessory_fill on public.rental_accessories;
create trigger trg_rental_accessory_fill before insert on public.rental_accessories for each row execute function public.rental_accessory_fill();

create or replace function public.rental_accessory_lock_delete()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_statut text;
begin
  select statut::text into v_statut from public.rentals where id = OLD.rental_id;
  if v_statut is not null and v_statut not in ('en_attente_confirmation', 'confirmee', 'reservee', 'annulee') then raise exception 'accessory_locked'; end if;
  return OLD;
end;
$$;
drop trigger if exists trg_rental_accessory_lock_delete on public.rental_accessories;
create trigger trg_rental_accessory_lock_delete before delete on public.rental_accessories for each row execute function public.rental_accessory_lock_delete();

-- Le total des accessoires suit les lignes (puis le prix de la location se recalcule).
create or replace function public.rental_accessory_total()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_rental uuid := case when TG_OP = 'DELETE' then OLD.rental_id else NEW.rental_id end;
begin
  update public.rentals set accessoires_total = coalesce((select sum(line_total) from public.rental_accessories where rental_id = v_rental), 0) where id = v_rental;
  return null;
end;
$$;
drop trigger if exists trg_rental_accessory_total on public.rental_accessories;
create trigger trg_rental_accessory_total after insert or update or delete on public.rental_accessories for each row execute function public.rental_accessory_total();

-- Quand les dates changent (prolongation, modification), les jours des accessoires suivent.
create or replace function public.rental_accessory_dates()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  update public.rental_accessories set days = NEW.duree_jours, line_total = round(quantity * unit_price * NEW.duree_jours, 2)
   where rental_id = NEW.id and (days is distinct from NEW.duree_jours);
  return null;
end;
$$;
drop trigger if exists trg_rental_accessory_dates on public.rentals;
create trigger trg_rental_accessory_dates after update of date_debut_prevue, date_fin_prevue on public.rentals for each row execute function public.rental_accessory_dates();

-- Choix d'un accessoire pour une location (quantité 0 = retirer). Tous les membres ; AUCUN prix n'est renvoyé.
create or replace function public.set_rental_accessory(p_rental_id uuid, p_key text, p_quantity int)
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
  if p_quantity is null or p_quantity < 0 or p_quantity > 20 then raise exception 'quantity_invalid'; end if;
  delete from public.rental_accessories where rental_id = p_rental_id and equipment_key = p_key;
  if p_quantity > 0 then
    insert into public.rental_accessories (agency_id, rental_id, equipment_key, quantity) values (v_agency, p_rental_id, p_key, p_quantity);
  end if;
end;
$$;
revoke all on function public.set_rental_accessory(uuid, text, int) from public, anon;
grant execute on function public.set_rental_accessory(uuid, text, int) to authenticated;

-- Plusieurs accessoires d'un coup (nouvelle réservation) : remplace la liste. items = [{"key": "siege_bebe", "quantity": 2}].
create or replace function public.set_rental_accessories(p_rental_id uuid, p_items jsonb)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_agency uuid;
  v_item jsonb;
begin
  select agency_id into v_agency from public.rentals where id = p_rental_id;
  if v_agency is null or not public.is_agency_member(v_agency) then raise exception 'forbidden'; end if;
  delete from public.rental_accessories where rental_id = p_rental_id;
  for v_item in select * from jsonb_array_elements(coalesce(p_items, '[]'::jsonb)) loop
    insert into public.rental_accessories (agency_id, rental_id, equipment_key, quantity) values (v_agency, p_rental_id, v_item ->> 'key', (v_item ->> 'quantity')::int);
  end loop;
end;
$$;
revoke all on function public.set_rental_accessories(uuid, jsonb) from public, anon;
grant execute on function public.set_rental_accessories(uuid, jsonb) to authenticated;

-- Les accessoires d'une location : quantités pour tous, prix SEULEMENT pour le propriétaire et le responsable.
create or replace function public.list_rental_accessories(p_rental_id uuid)
returns table (key text, label text, quantity int, unit_price numeric, line_total numeric)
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
           case when public.is_agency_manager(v_agency) then a.unit_price end, case when public.is_agency_manager(v_agency) then a.line_total end
      from public.rental_accessories a left join public.agency_equipment e on e.agency_id = a.agency_id and e.key = a.equipment_key
     where a.rental_id = p_rental_id order by e.sort, a.equipment_key;
end;
$$;
revoke all on function public.list_rental_accessories(uuid) from public, anon;
grant execute on function public.list_rental_accessories(uuid) to authenticated;

-- Les accessoires proposables à la réservation, avec la quantité disponible sur la période (prix par jour : propriétaire et responsable seulement).
create or replace function public.list_rentable_accessories(p_agency_id uuid, p_start timestamptz, p_end timestamptz, p_exclude_rental uuid default null)
returns table (key text, label text, daily_price numeric, available int)
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if not public.is_agency_member(p_agency_id) then raise exception 'forbidden'; end if;
  perform public.seed_agency_equipment(p_agency_id);
  return query
    select e.key, e.label, case when public.is_agency_manager(p_agency_id) then e.daily_price end,
           public.accessory_available(p_agency_id, e.key, p_start, p_end, p_exclude_rental)
      from public.agency_equipment e where e.agency_id = p_agency_id and e.active and e.rentable order by e.sort, e.key;
end;
$$;
revoke all on function public.list_rentable_accessories(uuid, timestamptz, timestamptz, uuid) from public, anon;
grant execute on function public.list_rentable_accessories(uuid, timestamptz, timestamptz, uuid) to authenticated;

-- L'inspection (départ et retour) contrôle les équipements essentiels ET les accessoires loués de cette location (avec la quantité) ; jamais un prix.
drop function if exists public.list_inspection_equipment(uuid);
create or replace function public.list_inspection_equipment(p_agency_id uuid, p_rental_id uuid default null)
returns table (key text, label text, category text, sort int, quantity int)
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_agency_member(p_agency_id) then raise exception 'forbidden'; end if;
  perform public.seed_agency_equipment(p_agency_id);
  return query
    select e.key, e.label, e.category, e.sort, coalesce(a.quantity, 1)
      from public.agency_equipment e
      left join public.rental_accessories a on a.agency_id = e.agency_id and a.equipment_key = e.key and a.rental_id = p_rental_id
     where e.agency_id = p_agency_id and e.active and (e.essential or a.id is not null) order by e.sort, e.key;
end;
$$;
revoke all on function public.list_inspection_equipment(uuid, uuid) from public, anon;
grant execute on function public.list_inspection_equipment(uuid, uuid) to authenticated;

-- ------------------------------------------------------------------ 4. prolongation réelle d'un retour en retard
create table if not exists public.rental_extensions (
  id uuid primary key default gen_random_uuid(),
  agency_id uuid not null references public.agencies (id) on delete cascade,
  rental_id uuid not null references public.rentals (id) on delete cascade,
  kind text not null default 'retard' check (kind in ('retard')),
  previous_end timestamptz not null,
  new_end timestamptz not null,
  minutes_late int not null,
  price_before numeric(10, 2) not null,
  price_after numeric(10, 2) not null,
  amount numeric(10, 2) not null,
  daily numeric(10, 2) not null default 0,
  days_label text not null default '1',
  prorata boolean not null default false,
  created_at timestamptz not null default now()
);
create index if not exists rental_extensions_rental_idx on public.rental_extensions (rental_id);
alter table public.rental_extensions enable row level security;
drop policy if exists "rental_extensions_manager_all" on public.rental_extensions;
create policy "rental_extensions_manager_all" on public.rental_extensions for all using (public.is_agency_manager(agency_id)) with check (public.is_agency_manager(agency_id));

alter table public.deposit_settlement_lines add column if not exists extension_id uuid references public.rental_extensions (id) on delete set null;

create or replace function public.settlement_lock()
returns trigger
language plpgsql
as $$
declare
  v_validated timestamptz;
begin
  if TG_TABLE_NAME = 'deposit_settlements' then
    if TG_OP = 'DELETE' then
      if OLD.validated_at is not null then raise exception 'settlement_validated'; end if;
      return OLD;
    end if;
    if OLD.validated_at is not null then raise exception 'settlement_validated'; end if;
    return NEW;
  end if;
  select validated_at into v_validated from public.deposit_settlements where id = case when TG_OP = 'DELETE' then OLD.settlement_id else NEW.settlement_id end;
  -- Une ligne validée ne change plus ; seul le lien vers la prolongation (posé une fois, à la clôture) est permis.
  if v_validated is not null then
    if TG_OP = 'UPDATE' and OLD.extension_id is null and NEW.extension_id is not null and (to_jsonb(NEW) - 'extension_id') = (to_jsonb(OLD) - 'extension_id') then return NEW; end if;
    raise exception 'settlement_validated';
  end if;
  return case when TG_OP = 'DELETE' then OLD else NEW end;
end;
$$;

-- Le rapport de retour peut être scellé après la validation (migration 0097) : la fonction ci-dessus reprend la version de 0097 pour la retenue elle-même.
create or replace function public.settlement_lock_retenue()
returns trigger
language plpgsql
as $$
begin
  if TG_OP = 'DELETE' then
    if OLD.validated_at is not null then raise exception 'settlement_validated'; end if;
    return OLD;
  end if;
  if OLD.report_sha256 is not null and (NEW.report_sha256 is distinct from OLD.report_sha256 or NEW.report_path is distinct from OLD.report_path or NEW.report_sealed_at is distinct from OLD.report_sealed_at) then
    raise exception 'report_seal_immutable';
  end if;
  if NEW.report_sha256 is not null and OLD.report_sha256 is null then NEW.report_sealed_at := now(); end if;
  if OLD.validated_at is not null
     and (to_jsonb(NEW) - 'report_path' - 'report_sha256' - 'report_sealed_at') is distinct from (to_jsonb(OLD) - 'report_path' - 'report_sha256' - 'report_sealed_at') then
    raise exception 'settlement_validated';
  end if;
  return NEW;
end;
$$;
drop trigger if exists trg_settlement_lock on public.deposit_settlements;
create trigger trg_settlement_lock before update or delete on public.deposit_settlements for each row execute function public.settlement_lock_retenue();
drop trigger if exists trg_settlement_lines_lock on public.deposit_settlement_lines;
create trigger trg_settlement_lines_lock before insert or update or delete on public.deposit_settlement_lines for each row execute function public.settlement_lock();

-- Montant de la prolongation due au retard (règle « le client doit prolonger »), calculé avec le MÊME prix que la prolongation existante
-- (jour entier dès la première heure) ou au prorata. Ne renvoie rien si la règle n'est pas « prolongation » ou si le retard est dans la tolérance.
create or replace function public.late_extension_quote(p_rental_id uuid)
returns table (real_return timestamptz, minutes int, new_end timestamptz, price_before numeric, price_after numeric, amount numeric, prorata boolean, daily numeric)
language plpgsql
stable
security definer
set search_path = public
as $$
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
$$;
revoke all on function public.late_extension_quote(uuid) from public, anon;
grant execute on function public.late_extension_quote(uuid) to authenticated;

-- À la clôture d'un retour en retard (règle « prolongation ») : la date de fin devient l'heure réelle du retour, le prix suit le calcul de prolongation,
-- et si la voiture était réservée juste après, le propriétaire est alerté. Les disponibilités et les statistiques lisent ensuite les vraies dates.
create or replace function public.apply_late_extension()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  q record;
  v_ext uuid;
  v_total numeric;
  v_next record;
  v_vehicle text;
  v_plate text;
begin
  if exists (select 1 from public.rental_extensions where rental_id = NEW.id and kind = 'retard') then return null; end if;
  select * into q from public.late_extension_quote(NEW.id);
  if q.minutes is null then return null; end if;
  perform set_config('m3ak.system', '1', true);
  update public.rentals set date_fin_prevue = q.new_end where id = NEW.id;
  select prix_total into v_total from public.rentals where id = NEW.id;
  if q.prorata and v_total > q.price_after then
    -- Le calcul de prolongation compte des jours entiers : au prorata, on retire la différence par une remise tracée.
    update public.rentals set remise_montant = coalesce(remise_montant, 0) + (v_total - q.price_after),
           remise_libelle = coalesce(nullif(btrim(remise_libelle), ''), 'Prolongation au prorata') where id = NEW.id;
  end if;
  insert into public.rental_extensions (agency_id, rental_id, previous_end, new_end, minutes_late, price_before, price_after, amount, daily, days_label, prorata)
  values (NEW.agency_id, NEW.id, OLD.date_fin_prevue, q.new_end, q.minutes, q.price_before, q.price_after, q.amount, q.daily,
          (case when q.prorata then round(q.minutes / 1440.0, 2)::text else ceil(q.minutes / 1440.0)::text end), q.prorata)
  returning id into v_ext;
  update public.deposit_settlement_lines l set extension_id = v_ext
    from public.deposit_settlements s where s.id = l.settlement_id and s.rental_id = NEW.id and l.kind = 'prolongation' and l.extension_id is null;
  perform set_config('m3ak.system', '', true);

  select trim(coalesce(marque, '') || ' ' || coalesce(modele, '')), immatriculation into v_vehicle, v_plate from public.vehicles where id = NEW.vehicle_id;
  for v_next in
    select r2.id, r2.numero, r2.date_debut_prevue, r2.branch_depart_id from public.rentals r2
     where r2.vehicle_id = NEW.vehicle_id and r2.id <> NEW.id and r2.statut::text in ('reservee', 'confirmee', 'en_attente_confirmation')
       and r2.date_debut_prevue < q.new_end and r2.date_debut_prevue >= OLD.date_fin_prevue - interval '1 minute'
  loop
    perform public.notify_agency(NEW.agency_id, 'late_return_conflict', 'rental', 'urgent',
      jsonb_build_object('vehicle', v_vehicle, 'plate', v_plate, 'rental', v_next.numero,
                         'time', to_char(v_next.date_debut_prevue at time zone 'Africa/Casablanca', 'HH24:MI')),
      array[v_next.branch_depart_id], 'managers', 'rental', v_next.id, 'late_return_conflict:' || v_next.id::text);
  end loop;
  return null;
end;
$$;
drop trigger if exists trg_apply_late_extension on public.rentals;
create trigger trg_apply_late_extension after update of statut on public.rentals
  for each row when (NEW.statut::text = 'terminee' and OLD.statut::text is distinct from 'terminee') execute function public.apply_late_extension();

-- ------------------------------------------------------------------ 5. retenue : règle de retard (prolongation réelle) et accessoires loués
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
  v_ext public.rental_extensions%rowtype;
  v_q record;
  v_qty int;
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
  --    « prolongation » (VRAIE prolongation de la location : jour entier dès la première heure, ou au prorata), ou « ne pas facturer ».
  select * into v_ext from public.rental_extensions where rental_id = p_rental_id and kind = 'retard' order by created_at desc limit 1;
  v_minutes := floor(extract(epoch from (v_ret.started_at - v_rental.date_fin_prevue)) / 60);
  if found then
    -- La prolongation existe déjà (la location a été clôturée avant la retenue) : la ligne la reprend telle quelle.
    insert into public.deposit_settlement_lines (settlement_id, agency_id, kind, label, basis, amount, extension_id)
    values (v_sid, v_rental.agency_id, 'prolongation', '', 'extend:' || v_ext.days_label || ':' || v_ext.daily || ':' || (case when v_ext.prorata then 1 else 0 end) || ':' || v_ext.minutes_late, v_ext.amount, v_ext.id);
  elsif v_minutes > v_set.late_tolerance_minutes and v_set.late_mode = 'hourly' then
    v_daily := coalesce(v_rental.prix_jour_applique, (select prix_jour from public.vehicles where id = v_rental.vehicle_id), 0);
    v_hours := ceil(v_minutes / 60.0);
    v_days := v_hours / 24;
    v_rem := v_hours - v_days * 24;
    v_cost := v_rem * v_set.late_fee_per_hour;
    if v_set.late_cap_to_day then v_cost := least(v_cost, v_daily); end if;
    insert into public.deposit_settlement_lines (settlement_id, agency_id, kind, label, basis, amount)
    values (v_sid, v_rental.agency_id, 'retard', '',
            'late:hourly:' || v_minutes || ':' || v_set.late_tolerance_minutes || ':' || v_set.late_fee_per_hour || ':' || (case when v_set.late_cap_to_day then 1 else 0 end) || ':' || v_days || ':' || v_rem || ':' || v_daily,
            round(v_days * v_daily + v_cost, 2));
  elsif v_set.late_mode = 'extend' then
    -- Montant annoncé = montant de la prolongation qui sera enregistrée à la clôture (même fonction de calcul).
    select * into v_q from public.late_extension_quote(p_rental_id);
    if v_q.minutes is not null then
      insert into public.deposit_settlement_lines (settlement_id, agency_id, kind, label, basis, amount)
      values (v_sid, v_rental.agency_id, 'prolongation', '',
              'extend:' || (case when v_q.prorata then round(v_q.minutes / 1440.0, 2) else ceil(v_q.minutes / 1440.0) end) || ':' || v_q.daily || ':' || (case when v_q.prorata then 1 else 0 end) || ':' || v_q.minutes, v_q.amount);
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
        -- Accessoire LOUÉ : le prix de remplacement de la liste, multiplié par la quantité louée.
        select coalesce(quantity, 1) into v_qty from public.rental_accessories where rental_id = p_rental_id and equipment_key = k;
        v_qty := coalesce(v_qty, 1);
        insert into public.deposit_settlement_lines (settlement_id, agency_id, kind, label, basis, amount)
        values (v_sid, v_rental.agency_id, 'equipement', coalesce(v_item.label, k), 'equipment:' || k || ':' || v_qty, round(coalesce(v_amount, v_item.price, 0) * v_qty, 2));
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
