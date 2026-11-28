-- M3ak — partie 3 : le retour du client. Retenue sur la caution calculée PAR LE SERVEUR.
--
-- Rien d'existant n'est supprimé. Tout ce qui est chiffré (barème, lignes de retenue) reste réservé au propriétaire et au responsable :
-- un employé fait le constat (inspection de retour) sans voir un seul montant, puis le propriétaire est prévenu.
--
--  * `damage_category(zone, type)` : catégorie de barème d'un dommage (rayure, bosse, jante, pare-brise, rétroviseur, intérieur) ;
--  * `compute_deposit_settlement(location)` : lignes de retenue à partir des dommages confirmés, du carburant, du retard, des équipements
--    manquants et du nettoyage, avec la base de calcul de chaque ligne ; la retenue ne dépasse jamais la caution (le reste = « reste à payer ») ;
--  * si l'inspection de départ manque (ou a été passée), les lignes de dommage sont DÉSACTIVÉES : le propriétaire peut les activer avec une raison ;
--  * `adjust_settlement_line`, `set_settlement_line_enabled` : toute modification demande une raison et garde l'ancien montant ;
--  * `validate_settlement` : enregistre la restitution dans les cautions existantes et crée un paiement dû s'il reste à payer ; ensuite plus rien ne change.

-- ------------------------------------------------------------------ barème : équipements du contrat, tarif horaire du retard
alter table public.equipment_prices drop constraint if exists equipment_prices_equipment_check;
alter table public.equipment_prices add constraint equipment_prices_equipment_check check (equipment in (
  'roue_secours', 'cric', 'triangle', 'gilet', 'papiers', 'double_cles', 'siege_bebe',
  'triangle_gilet', 'extincteur', 'autoradio_gps', 'chargeur', 'carte_grise_vehicule', 'assurance_vehicule'));

alter table public.agency_inspection_settings
  add column if not exists late_fee_per_hour numeric(10, 2) not null default 50 check (late_fee_per_hour >= 0);

create or replace function public.ensure_inspection_pricing(p_agency_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_agency_manager(p_agency_id) then raise exception 'not_allowed'; end if;
  insert into public.damage_price_grid (agency_id, category, severity, amount)
  select p_agency_id, c, s, a from (values
    ('rayure', 'leger', 300), ('rayure', 'modere', 500), ('rayure', 'grave', 800),
    ('bosse', 'leger', 500), ('bosse', 'modere', 900), ('bosse', 'grave', 1500),
    ('jante', 'leger', 300), ('jante', 'modere', 500), ('jante', 'grave', 900),
    ('pare_brise', 'leger', 400), ('pare_brise', 'modere', 1000), ('pare_brise', 'grave', 2000),
    ('retroviseur', 'leger', 300), ('retroviseur', 'modere', 600), ('retroviseur', 'grave', 1200),
    ('interieur', 'leger', 200), ('interieur', 'modere', 400), ('interieur', 'grave', 800)
  ) as v(c, s, a) on conflict do nothing;
  insert into public.equipment_prices (agency_id, equipment, amount)
  select p_agency_id, e, a from (values
    ('triangle', 100), ('gilet', 50), ('cric', 250), ('roue_secours', 600), ('double_cles', 800), ('papiers', 200), ('siege_bebe', 300),
    ('triangle_gilet', 150), ('extincteur', 300), ('autoradio_gps', 800), ('chargeur', 100), ('carte_grise_vehicule', 200), ('assurance_vehicule', 100)
  ) as v(e, a) on conflict do nothing;
  insert into public.agency_inspection_settings (agency_id) values (p_agency_id) on conflict do nothing;
end;
$$;
revoke all on function public.ensure_inspection_pricing(uuid) from public, anon;
grant execute on function public.ensure_inspection_pricing(uuid) to authenticated;

-- ------------------------------------------------------------------ lignes et retenue : colonnes en plus
alter table public.deposit_settlement_lines
  add column if not exists enabled boolean not null default true,
  add column if not exists uncertain boolean not null default false,
  add column if not exists enabled_reason text;
alter table public.deposit_settlements
  add column if not exists departure_missing boolean not null default false,
  add column if not exists client_signature_path text,
  add column if not exists client_signature_sha256 text check (client_signature_sha256 is null or client_signature_sha256 ~ '^[0-9a-f]{64}$'),
  add column if not exists client_signed_at timestamptz;

-- Une retenue validée ne change plus jamais.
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
  if v_validated is not null then raise exception 'settlement_validated'; end if;
  return case when TG_OP = 'DELETE' then OLD else NEW end;
end;
$$;
drop trigger if exists trg_settlement_lock on public.deposit_settlements;
create trigger trg_settlement_lock before update or delete on public.deposit_settlements for each row execute function public.settlement_lock();
drop trigger if exists trg_settlement_lines_lock on public.deposit_settlement_lines;
create trigger trg_settlement_lines_lock before insert or update or delete on public.deposit_settlement_lines for each row execute function public.settlement_lock();

-- ------------------------------------------------------------------ catégorie de barème d'un dommage
create or replace function public.damage_category(p_zone text, p_type text)
returns text
language sql
immutable
as $$
  select case
    when p_zone like 'jante\_%' or p_type = 'jante_frottee' then 'jante'
    when p_zone in ('pare_brise', 'lunette_arriere', 'vitre') then 'pare_brise'
    when p_zone like 'retroviseur\_%' then 'retroviseur'
    when p_zone in ('tableau_de_bord', 'siege_avant', 'siege_arriere', 'coffre_interieur', 'interieur') then 'interieur'
    when p_type = 'bosse' then 'bosse'
    else 'rayure'
  end;
$$;

-- ------------------------------------------------------------------ totaux (jamais plus que la caution)
create or replace function public.recalc_settlement(p_settlement_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_deposit numeric(10, 2);
  v_sum numeric(10, 2);
begin
  select coalesce(d.montant_bloque, 0) into v_deposit
    from public.deposit_settlements s left join public.deposits d on d.id = s.deposit_id where s.id = p_settlement_id;
  select coalesce(sum(amount), 0) into v_sum from public.deposit_settlement_lines where settlement_id = p_settlement_id and enabled;
  update public.deposit_settlements
     set total_retained = least(v_sum, coalesce(v_deposit, 0)),
         total_returned = greatest(0, coalesce(v_deposit, 0) - v_sum),
         amount_due = greatest(0, v_sum - coalesce(v_deposit, 0))
   where id = p_settlement_id;
end;
$$;
revoke all on function public.recalc_settlement(uuid) from public, anon, authenticated;

-- ------------------------------------------------------------------ calcul de la retenue (serveur)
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

  -- 3. retard (au-delà de la tolérance, heure commencée due)
  v_minutes := floor(extract(epoch from (v_ret.started_at - v_rental.date_fin_prevue)) / 60);
  if v_minutes > v_set.late_tolerance_minutes then
    v_hours := ceil(v_minutes / 60.0);
    insert into public.deposit_settlement_lines (settlement_id, agency_id, kind, label, basis, amount)
    values (v_sid, v_rental.agency_id, 'retard', '', 'late:' || v_minutes || ':' || v_set.late_tolerance_minutes || ':' || v_set.late_fee_per_hour, v_hours * v_set.late_fee_per_hour);
  end if;

  -- 4. équipements présents au départ et manquants au retour
  if v_dep.id is not null and v_dep.equipment is not null and v_ret.equipment is not null then
    for k in select key from jsonb_object_keys(v_ret.equipment) as key loop
      if v_ret.equipment ->> k = 'missing' and v_dep.equipment ->> k = 'present' then
        select amount into v_amount from public.equipment_prices where agency_id = v_rental.agency_id and equipment = k;
        insert into public.deposit_settlement_lines (settlement_id, agency_id, kind, label, basis, amount)
        values (v_sid, v_rental.agency_id, 'equipement', k, 'equipment:' || k, coalesce(v_amount, 0));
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

-- ------------------------------------------------------------------ ajuster une ligne / activer une ligne incertaine (propriétaire ou responsable, raison obligatoire)
create or replace function public.adjust_settlement_line(p_line_id uuid, p_amount numeric, p_reason text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_line public.deposit_settlement_lines%rowtype;
begin
  select * into v_line from public.deposit_settlement_lines where id = p_line_id;
  if not found then raise exception 'line_not_found'; end if;
  if not public.is_agency_manager(v_line.agency_id) then raise exception 'not_allowed'; end if;
  if p_amount is null or p_amount < 0 then raise exception 'amount_invalid'; end if;
  if length(btrim(coalesce(p_reason, ''))) < 3 then raise exception 'adjust_reason_required'; end if;
  update public.deposit_settlement_lines
     set adjusted_from = coalesce(adjusted_from, amount), amount = p_amount, adjust_reason = btrim(p_reason), adjusted_by = auth.uid()
   where id = p_line_id;
  perform public.recalc_settlement(v_line.settlement_id);
end;
$$;
revoke all on function public.adjust_settlement_line(uuid, numeric, text) from public, anon;
grant execute on function public.adjust_settlement_line(uuid, numeric, text) to authenticated;

create or replace function public.set_settlement_line_enabled(p_line_id uuid, p_enabled boolean, p_reason text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_line public.deposit_settlement_lines%rowtype;
begin
  select * into v_line from public.deposit_settlement_lines where id = p_line_id;
  if not found then raise exception 'line_not_found'; end if;
  if not public.is_agency_manager(v_line.agency_id) then raise exception 'not_allowed'; end if;
  if length(btrim(coalesce(p_reason, ''))) < 3 then raise exception 'enable_reason_required'; end if;
  update public.deposit_settlement_lines set enabled = p_enabled, enabled_reason = btrim(p_reason) where id = p_line_id;
  perform public.recalc_settlement(v_line.settlement_id);
end;
$$;
revoke all on function public.set_settlement_line_enabled(uuid, boolean, text) from public, anon;
grant execute on function public.set_settlement_line_enabled(uuid, boolean, text) to authenticated;

-- ------------------------------------------------------------------ « Le client a vu les preuves »
create or replace function public.sign_settlement(p_settlement_id uuid, p_signature_path text, p_signature_sha256 text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_agency uuid;
begin
  select agency_id into v_agency from public.deposit_settlements where id = p_settlement_id;
  if v_agency is null then raise exception 'settlement_not_found'; end if;
  if not public.is_agency_manager(v_agency) then raise exception 'not_allowed'; end if;
  if p_signature_sha256 !~ '^[0-9a-f]{64}$' or length(coalesce(p_signature_path, '')) < 3 then raise exception 'signature_invalid'; end if;
  update public.deposit_settlements set client_signature_path = p_signature_path, client_signature_sha256 = p_signature_sha256, client_signed_at = now() where id = p_settlement_id;
end;
$$;
revoke all on function public.sign_settlement(uuid, text, text) from public, anon;
grant execute on function public.sign_settlement(uuid, text, text) to authenticated;

-- ------------------------------------------------------------------ valider : restitution dans les cautions existantes, paiement dû s'il reste à payer
create or replace function public.validate_settlement(p_settlement_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_s public.deposit_settlements%rowtype;
  v_insp public.inspections%rowtype;
begin
  select * into v_s from public.deposit_settlements where id = p_settlement_id;
  if not found then raise exception 'settlement_not_found'; end if;
  if not public.is_agency_manager(v_s.agency_id) then raise exception 'not_allowed'; end if;
  if v_s.validated_at is not null then raise exception 'settlement_validated'; end if;
  select * into v_insp from public.inspections where rental_id = v_s.rental_id and type::text = 'retour' order by created_at desc limit 1;
  if not found or (not v_insp.skipped and coalesce(v_insp.etat, '') not in ('analysee', 'signee')) then raise exception 'return_inspection_required'; end if;
  -- Une ligne de dommage encore incertaine et non activée reste à 0 : elle n'est jamais comptée sans décision du propriétaire.
  perform public.recalc_settlement(p_settlement_id);
  select * into v_s from public.deposit_settlements where id = p_settlement_id;

  update public.deposits
     set montant_retenu = v_s.total_retained, montant_restitue = v_s.total_returned,
         statut = case when v_s.total_retained = 0 then 'restituee'::public.deposit_status when v_s.total_returned = 0 then 'retenue'::public.deposit_status else 'partiellement_retenue'::public.deposit_status end,
         updated_at = now()
   where id = v_s.deposit_id;
  if v_s.amount_due > 0 then
    insert into public.payments (agency_id, rental_id, montant, methode, statut) values (v_s.agency_id, v_s.rental_id, v_s.amount_due, 'especes', 'en_attente');
  end if;
  update public.deposit_settlements set validated_by = auth.uid(), validated_at = now() where id = p_settlement_id;
end;
$$;
revoke all on function public.validate_settlement(uuid) from public, anon;
grant execute on function public.validate_settlement(uuid) to authenticated;

-- ------------------------------------------------------------------ « Valider l'état » : un constat de retour fait par un employé prévient le propriétaire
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
  -- Constat de RETOUR fait par un employé : le propriétaire est prévenu pour valider la retenue sur la caution.
  if v_insp.type::text = 'retour' and v_insp.rental_id is not null and not public.is_agency_manager(v_insp.agency_id) then
    perform public.notify_agency(v_insp.agency_id, 'settlement_pending', 'rental', 'warning', public.notification_rental_context(v_insp.rental_id),
      null, 'managers', 'rental', v_insp.rental_id, 'settlement_pending:' || v_insp.rental_id::text);
  end if;
  return v_created;
end;
$$;
revoke all on function public.validate_inspection_state(uuid) from public;
grant execute on function public.validate_inspection_state(uuid) to authenticated;
