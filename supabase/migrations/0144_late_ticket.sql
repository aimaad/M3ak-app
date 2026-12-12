-- M3ak — fiche « billet en retard » : frais de retard (un seul calcul), relances, blocage de client, modèle de message.
--
--   * 4e règle de retard « par jour » (jour de retard ENTAMÉ × prix du jour de la location) ; les 3 règles existantes ne changent pas ;
--   * plafond PERMANENT du mode « à l'heure » : jamais plus que le prix d'une journée pour les heures qui restent après les jours entiers
--     (le réglage « plafonner » disparaît : il est forcé à « oui ») ;
--   * `rental_late_fee` : LE calcul des frais de retard (fiche location, bientôt l'accueil) — interne, jamais appelable par l'application ;
--   * `rental_late_overview` : tout ce que la fiche « en retard » affiche, calculé par le serveur ; les montants sont masqués sans le droit
--     de les voir (`can_see_amounts`) — la fiche ne reçoit alors que deux indications sans chiffre ;
--   * relances : résultat d'un appel, message envoyé (écrits par le serveur dans le journal de l'agence : auteur et heure du serveur) ;
--   * blocage d'un client (propriétaire et responsable) : une NOUVELLE réservation pour un client bloqué est refusée par le serveur ;
--   * modèle de message de relance par agence (français et arabe), modifiable par le propriétaire.

-- ------------------------------------------------------------------ 1. règles de retard
alter table public.agency_inspection_settings drop constraint if exists agency_inspection_settings_late_mode_check;
alter table public.agency_inspection_settings add constraint agency_inspection_settings_late_mode_check check (late_mode in ('hourly', 'daily', 'extend', 'none'));

-- Plafond permanent : on force « oui » pour tout le monde, et pour toute écriture future.
update public.agency_inspection_settings set late_cap_to_day = true where late_cap_to_day is distinct from true;
create or replace function public.force_late_cap()
returns trigger language plpgsql as $$
begin
  new.late_cap_to_day := true;
  return new;
end;
$$;
drop trigger if exists trg_force_late_cap on public.agency_inspection_settings;
create trigger trg_force_late_cap before insert or update on public.agency_inspection_settings for each row execute function public.force_late_cap();

-- ------------------------------------------------------------------ 2. la retenue au retour suit les mêmes règles (mode « par jour » + plafond permanent)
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
  v_t record;
begin
  select * into v_rental from public.rentals where id = p_rental_id;
  if not found then raise exception 'rental_not_found'; end if;
  if not public.can_validate_settlement(v_rental.agency_id) then raise exception 'not_allowed'; end if;

  select id into v_sid from public.deposit_settlements where rental_id = p_rental_id;
  if v_sid is not null and not p_reset then return v_sid; end if;

  select * into v_ret from public.inspections where rental_id = p_rental_id and type::text = 'retour' and version = 2 order by created_at desc limit 1;
  if not found then raise exception 'return_inspection_required'; end if;
  select * into v_dep from public.inspections where rental_id = p_rental_id and type::text in ('depart', 'reference') order by created_at desc limit 1;
  select * into v_deposit from public.deposits where rental_id = p_rental_id;

  perform public.inspection_pricing_seed(v_rental.agency_id);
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
      select * into v_t from public.damage_amount_for(p_rental_id, v_f.zone, v_f.type, v_f.gravite);
      insert into public.deposit_settlement_lines (settlement_id, agency_id, kind, label, basis, finding_id, amount, enabled, uncertain)
      values (v_sid, v_rental.agency_id, 'dommage', v_f.zone || ':' || v_f.type || ':' || v_f.gravite,
              -- « tariff:groupe:famille:gravité:barème:coefficient:origine » : la ligne montre son calcul et son origine (barème signé ou barème actuel).
              'tariff:' || v_t.zone_group || ':' || v_t.family || ':' || v_f.gravite || ':' || trim_scale(v_t.base) || ':' || trim_scale(v_t.coef) || ':' || v_t.source,
              v_f.id, v_t.amount, not v_uncertain, v_uncertain);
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
    -- Plafond permanent : jamais plus que le prix d'une journée pour les heures restantes (le réglage « plafonner » n'existe plus).
    v_cost := least(v_cost, v_daily);
    insert into public.deposit_settlement_lines (settlement_id, agency_id, kind, label, basis, amount)
    values (v_sid, v_rental.agency_id, 'retard', '',
            'late:hourly:' || v_minutes || ':' || v_set.late_tolerance_minutes || ':' || v_set.late_fee_per_hour || ':' || 1 || ':' || v_days || ':' || v_rem || ':' || v_daily,
            round(v_days * v_daily + v_cost, 2));
  elsif v_minutes > v_set.late_tolerance_minutes and v_set.late_mode = 'daily' then
    -- « Par jour » : chaque jour de retard ENTAMÉ est facturé au prix du jour de la location (une seule règle de calcul : rental_late_fee).
    v_daily := coalesce(v_rental.prix_jour_applique, (select prix_jour from public.vehicles where id = v_rental.vehicle_id), 0);
    v_days := ceil(v_minutes / 1440.0);
    insert into public.deposit_settlement_lines (settlement_id, agency_id, kind, label, basis, amount)
    values (v_sid, v_rental.agency_id, 'retard', '', 'late:daily:' || v_minutes || ':' || v_set.late_tolerance_minutes || ':' || v_days || ':' || v_daily, round(v_days * v_daily, 2));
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

-- ------------------------------------------------------------------ 3. frais de retard : UN seul calcul
create or replace function public.rental_late_fee(p_rental_id uuid, p_now timestamptz default now())
returns table (minutes int, days_started int, fee numeric, mode text, daily numeric, per_hour numeric, tolerance int)
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_r public.rentals%rowtype;
  v_s public.agency_inspection_settings%rowtype;
  v_min int;
  v_daily numeric;
  v_hours int;
  v_days int;
  v_rem int;
  v_fee numeric := 0;
begin
  select * into v_r from public.rentals where id = p_rental_id;
  if not found then return; end if;
  select * into v_s from public.agency_inspection_settings where agency_id = v_r.agency_id;
  v_min := greatest(0, floor(extract(epoch from (p_now - v_r.date_fin_prevue)) / 60))::int;
  v_daily := coalesce(v_r.prix_jour_applique, (select prix_jour from public.vehicles where id = v_r.vehicle_id), 0);
  mode := coalesce(v_s.late_mode, 'hourly');
  tolerance := coalesce(v_s.late_tolerance_minutes, 60);
  per_hour := coalesce(v_s.late_fee_per_hour, 50);
  daily := v_daily;
  minutes := v_min;
  days_started := ceil(v_min / 1440.0)::int;
  if v_min > tolerance and mode <> 'none' then
    if mode = 'hourly' then
      -- Jours entiers au prix du jour ; les heures restantes à l'heure, sans jamais dépasser le prix d'une journée.
      v_hours := ceil(v_min / 60.0)::int;
      v_days := v_hours / 24;
      v_rem := v_hours - v_days * 24;
      v_fee := v_days * v_daily + least(v_rem * per_hour, v_daily);
    elsif mode = 'daily' then
      v_fee := days_started * v_daily;
    else
      v_fee := case when coalesce(v_s.late_extension_prorata, false) then round(v_daily * v_min / 1440.0, 2) else days_started * v_daily end;
    end if;
  end if;
  fee := round(v_fee, 2);
  return next;
end;
$$;
revoke all on function public.rental_late_fee(uuid, timestamptz) from public, anon, authenticated;
grant execute on function public.rental_late_fee(uuid, timestamptz) to service_role;

-- ------------------------------------------------------------------ 4. client bloqué
alter table public.customers add column if not exists blocked_at timestamptz, add column if not exists blocked_by uuid references auth.users (id) on delete set null;

create or replace function public.guard_blocked_customer()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if exists (select 1 from public.customers c where c.id = new.customer_id and c.blocked_at is not null) then
    raise exception 'customer_blocked';
  end if;
  return new;
end;
$$;
drop trigger if exists trg_rentals_blocked_customer on public.rentals;
create trigger trg_rentals_blocked_customer before insert on public.rentals for each row execute function public.guard_blocked_customer();

-- Bloquer / débloquer : propriétaire et responsable seulement ; chaque action est notée dans le journal (auteur et heure du serveur).
create or replace function public.set_customer_blocked(p_customer_id uuid, p_blocked boolean, p_rental_id uuid default null)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_c public.customers%rowtype;
  v_numero text;
begin
  select * into v_c from public.customers where id = p_customer_id;
  if not found or coalesce(public.agency_role_of(v_c.agency_id)::text, '') not in ('owner', 'manager') then
    raise exception 'block_not_allowed';
  end if;
  if p_rental_id is not null then
    select numero into v_numero from public.rentals where id = p_rental_id and agency_id = v_c.agency_id;
  end if;
  if (v_c.blocked_at is not null) = p_blocked then return; end if;
  update public.customers set blocked_at = case when p_blocked then now() end, blocked_by = case when p_blocked then auth.uid() end where id = v_c.id;
  perform public.audit_event(v_c.agency_id, case when p_blocked then 'customer_blocked' else 'customer_unblocked' end, v_c.nom_complet,
    jsonb_build_object('customer_id', v_c.id, 'rental', v_numero));
end;
$$;
revoke all on function public.set_customer_blocked(uuid, boolean, uuid) from public, anon;
grant execute on function public.set_customer_blocked(uuid, boolean, uuid) to authenticated;

-- ------------------------------------------------------------------ 5. relances écrites dans le journal par le serveur
create or replace function public.note_call_result(p_rental_id uuid, p_result text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_r record;
begin
  if p_result not in ('joint', 'no_answer', 'voicemail') then raise exception 'result_invalid'; end if;
  select id, agency_id, numero into v_r from public.rentals where id = p_rental_id;
  if v_r.id is null or not public.can_access_rental(v_r.id) then raise exception 'rental_not_found'; end if;
  perform public.audit_event(v_r.agency_id, 'rental_call_result', coalesce(nullif(v_r.numero, ''), v_r.id::text), jsonb_build_object('result', p_result));
end;
$$;
revoke all on function public.note_call_result(uuid, text) from public, anon;
grant execute on function public.note_call_result(uuid, text) to authenticated;

create or replace function public.note_late_message(p_rental_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_r record;
begin
  select id, agency_id, numero into v_r from public.rentals where id = p_rental_id;
  if v_r.id is null or not public.can_access_rental(v_r.id) then raise exception 'rental_not_found'; end if;
  perform public.audit_event(v_r.agency_id, 'rental_late_message', coalesce(nullif(v_r.numero, ''), v_r.id::text), null);
end;
$$;
revoke all on function public.note_late_message(uuid) from public, anon;
grant execute on function public.note_late_message(uuid) to authenticated;

-- ------------------------------------------------------------------ 6. modèle de message de relance (par agence, propriétaire seulement pour écrire)
create table if not exists public.agency_late_settings (
  agency_id uuid primary key references public.agencies (id) on delete cascade,
  message_fr text check (message_fr is null or length(message_fr) <= 1000),
  message_ar text check (message_ar is null or length(message_ar) <= 1000),
  updated_by uuid references auth.users (id) on delete set null,
  updated_at timestamptz not null default now()
);
alter table public.agency_late_settings enable row level security;
drop policy if exists "agency_late_settings_select" on public.agency_late_settings;
drop policy if exists "agency_late_settings_write" on public.agency_late_settings;
create policy "agency_late_settings_select" on public.agency_late_settings for select using (public.is_agency_member(agency_id));
create policy "agency_late_settings_write" on public.agency_late_settings for all
  using (public.agency_role_of(agency_id) = 'owner') with check (public.agency_role_of(agency_id) = 'owner');
revoke all on public.agency_late_settings from anon;
grant select, insert, update, delete on public.agency_late_settings to authenticated;

-- ------------------------------------------------------------------ 7. la fiche « en retard » : tout est calculé ici
create or replace function public.rental_late_overview(p_rental_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  r public.rentals%rowtype;
  c public.customers%rowtype;
  f record;
  v_see boolean;
  v_status text;
  v_paid numeric;
  v_balance numeric;
  v_deposit numeric;
  v_total numeric;
  v_coverage int;
  v_role text;
begin
  select * into r from public.rentals where id = p_rental_id;
  if not found or not public.can_access_rental(r.id) then raise exception 'rental_not_found'; end if;
  select * into c from public.customers where id = r.customer_id;
  select * into f from public.rental_late_fee(r.id);
  v_see := public.can_see_amounts(r.agency_id);
  v_role := coalesce(public.agency_role_of(r.agency_id)::text, '');
  v_status := public.rental_display_status(r.statut::text, r.date_debut_prevue, r.date_fin_prevue, r.date_depart_reel, public.rental_closure_pending(r.id), now());
  select coalesce(sum(p.montant), 0) into v_paid from public.payments p where p.rental_id = r.id and p.statut::text = 'paye';
  v_paid := greatest(v_paid, coalesce(r.acompte_paye, 0));
  v_balance := greatest(0, coalesce(r.prix_total, 0) - v_paid);
  v_deposit := coalesce((select d.montant_bloque from public.deposits d where d.rental_id = r.id), r.caution_montant, 0);
  v_total := v_balance + coalesce(f.fee, 0);
  v_coverage := case when v_total > 0 then least(100, round(v_deposit * 100 / v_total))::int end;

  return jsonb_build_object(
    'rental_id', r.id, 'numero', r.numero, 'display_status', v_status, 'due_at', r.date_fin_prevue,
    'minutes_late', coalesce(f.minutes, 0), 'days_started', coalesce(f.days_started, 0),
    'mode', f.mode, 'tolerance', f.tolerance,
    -- Sans le droit de voir les montants : deux indications, aucun chiffre.
    'fee_running', coalesce(f.fee, 0) > 0, 'deposit_insufficient', v_total > v_deposit,
    'amounts', case when v_see then jsonb_build_object(
        'fee', f.fee, 'daily', f.daily, 'per_hour', f.per_hour, 'days', coalesce(r.duree_jours, 1), 'rental_total', coalesce(r.prix_total, 0),
        'paid', v_paid, 'balance', v_balance, 'total_due', v_total, 'deposit', v_deposit, 'coverage', v_coverage) end,
    'blocked', coalesce((
      select jsonb_agg(jsonb_build_object('id', x.id, 'numero', x.numero, 'customer_id', x.customer_id, 'customer_name', cu.nom_complet,
                                          'start', x.date_debut_prevue, 'end', x.date_fin_prevue) order by x.date_debut_prevue)
        from public.rentals x join public.customers cu on cu.id = x.customer_id
       where x.vehicle_id = r.vehicle_id and x.id <> r.id and x.statut::text in ('en_attente_confirmation', 'confirmee', 'reservee')
         and x.date_fin_prevue > now() and public.can_access_rental(x.id)), '[]'::jsonb),
    'customer', jsonb_build_object(
      'id', c.id, 'name', c.nom_complet,
      'cin_masked', case when length(coalesce(c.cin_ou_passeport, '')) > 5 then left(c.cin_ou_passeport, 2) || '•••' || right(c.cin_ou_passeport, 3) end,
      'rentals', (select count(*) from public.rentals y where y.customer_id = c.id and y.statut::text <> 'annulee'),
      'previous_late', (select count(*) from public.rentals y where y.customer_id = c.id and y.id <> r.id and y.statut::text = 'terminee'
                         and y.date_retour_reel > y.date_fin_prevue + make_interval(mins => coalesce(f.tolerance, 60))),
      'address', nullif(concat_ws(', ', nullif(btrim(coalesce(c.adresse, '')), ''), nullif(btrim(coalesce(c.ville, '')), '')), ''),
      'blocked', c.blocked_at is not null, 'blocked_at', c.blocked_at),
    'can_block', v_role in ('owner', 'manager'),
    'message', (select jsonb_build_object('fr', s.message_fr, 'ar', s.message_ar) from public.agency_late_settings s where s.agency_id = r.agency_id),
    'events', coalesce((
      select jsonb_agg(jsonb_build_object('action', l.action, 'at', l.created_at, 'first_name', nullif(split_part(btrim(coalesce(l.actor_name, '')), ' ', 1), ''), 'result', l.details ->> 'result') order by l.created_at desc)
        from public.agency_audit_log l
       where l.agency_id = r.agency_id
         and ((l.target_label in (r.numero, r.id::text) and l.action in ('rental_reminder_call', 'rental_call_result', 'rental_late_message'))
           or (l.action in ('customer_blocked', 'customer_unblocked') and l.details ->> 'customer_id' = c.id::text))), '[]'::jsonb)
  );
end;
$$;
revoke all on function public.rental_late_overview(uuid) from public, anon;
grant execute on function public.rental_late_overview(uuid) to authenticated;
