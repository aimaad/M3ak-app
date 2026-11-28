-- M3ak — retenue sur la caution validée au comptoir, par l'employé ou le propriétaire ; une fois validée, elle est DÉFINITIVE.
--
-- Décision : la « retenue sur devis » (partie B de la mission « prix des dommages ») est ANNULÉE : pas de clause « retenue sur facture », pas de retenue provisoire,
-- pas de facture après coup. La retenue est calculée et validée AU RETOUR ; une fois la caution restituée, plus rien ne peut la modifier, ni l'employé ni le propriétaire.
--
--  * Réglage « Les employés peuvent valider la retenue » (propriétaire, activé par défaut) ; désactivé : l'employé fait le constat, le propriétaire valide (comportement d'avant).
--  * L'employé lit la retenue (une ligne par élément, base de calcul) et, pour chaque ligne : accepte (par défaut), modifie le montant ou retire la ligne, avec une raison
--    OBLIGATOIRE (geste commercial, client fidèle, dommage contesté, erreur de détection, autre + texte). Jamais au-dessus du montant calculé (le client ne paie pas plus que le barème signé).
--  * Chaque action est écrite dans `inspection_audit` : ancien montant, nouveau, raison, auteur, heure. Les écritures directes dans les tables de retenue sont supprimées :
--    tout passe par des fonctions qui contrôlent l'agence, le rôle et le réglage.
--  * La validation exige la signature du client, enregistre la restitution et prévient le propriétaire (« Retenue validée par Ahmed : 980 MAD, 1 ligne modifiée… »).
--  * La caution (`deposits`) ne se modifie plus après la validation.

alter table public.agency_departure_policies add column if not exists employees_can_validate_retenue boolean not null default true;

create or replace function public.can_validate_settlement(p_agency_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(
    public.is_agency_manager(p_agency_id)
    or (public.is_agency_member(p_agency_id) and coalesce((select p.employees_can_validate_retenue from public.agency_departure_policies p where p.agency_id = p_agency_id), true)),
    false);
$$;
revoke all on function public.can_validate_settlement(uuid) from public, anon;
grant execute on function public.can_validate_settlement(uuid) to authenticated, service_role;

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
  end if;
  return v_policy;
end;
$function$;

-- ------------------------------------------------------------------ colonnes de traçabilité des lignes
alter table public.deposit_settlement_lines
  add column if not exists adjust_reason_code text check (adjust_reason_code is null or adjust_reason_code in ('geste_commercial', 'client_fidele', 'dommage_conteste', 'erreur_detection', 'autre')),
  add column if not exists adjusted_at timestamptz,
  add column if not exists removed boolean not null default false,
  add column if not exists removed_by uuid references auth.users (id),
  add column if not exists removed_at timestamptz,
  add column if not exists removed_reason_code text check (removed_reason_code is null or removed_reason_code in ('geste_commercial', 'client_fidele', 'dommage_conteste', 'erreur_detection', 'autre'));

-- Écritures directes supprimées : lecture seule pour les membres autorisés (propriétaire, responsable, employé si le réglage l'autorise) ; les écritures passent par les fonctions.
drop policy if exists "deposit_settlements_manager_all" on public.deposit_settlements;
drop policy if exists "deposit_settlement_lines_manager_all" on public.deposit_settlement_lines;
drop policy if exists "deposit_settlements_select" on public.deposit_settlements;
drop policy if exists "deposit_settlement_lines_select" on public.deposit_settlement_lines;
create policy "deposit_settlements_select" on public.deposit_settlements for select using (public.can_validate_settlement(agency_id));
create policy "deposit_settlement_lines_select" on public.deposit_settlement_lines for select using (public.can_validate_settlement(agency_id));

-- ------------------------------------------------------------------ valeurs de départ du barème (sans contrôle d'utilisateur : le calcul de la retenue en a besoin pour un employé)
create or replace function public.inspection_pricing_seed(p_agency_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  perform public.seed_category_coefficients(p_agency_id);
  perform public.seed_damage_tariff(p_agency_id);
  insert into public.equipment_prices (agency_id, equipment, amount)
  select p_agency_id, e, a from (values
    ('triangle', 100), ('gilet', 50), ('cric', 250), ('roue_secours', 600), ('double_cles', 800), ('papiers', 200), ('siege_bebe', 300),
    ('triangle_gilet', 150), ('extincteur', 300), ('autoradio_gps', 800), ('chargeur', 100), ('carte_grise_vehicule', 200), ('assurance_vehicule', 100)
  ) as v(e, a) on conflict do nothing;
  insert into public.agency_inspection_settings (agency_id) values (p_agency_id) on conflict do nothing;
end;
$$;
revoke all on function public.inspection_pricing_seed(uuid) from public, anon, authenticated;

create or replace function public.ensure_inspection_pricing(p_agency_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_agency_manager(p_agency_id) then raise exception 'not_allowed'; end if;
  perform public.inspection_pricing_seed(p_agency_id);
end;
$$;
revoke all on function public.ensure_inspection_pricing(uuid) from public, anon;
grant execute on function public.ensure_inspection_pricing(uuid) to authenticated;

-- ------------------------------------------------------------------ calcul de la retenue : propriétaire, responsable, et employé si le réglage l'autorise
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

-- ------------------------------------------------------------------ une action sur une ligne : accepter (par défaut), modifier le montant, retirer, remettre
create or replace function public.settlement_line_action(p_line_id uuid, p_action text, p_amount numeric default null, p_reason_code text default null, p_reason_text text default null)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_line public.deposit_settlement_lines%rowtype;
  v_s public.deposit_settlements%rowtype;
  v_original numeric;
  v_insp uuid;
  v_text text := nullif(btrim(coalesce(p_reason_text, '')), '');
begin
  select * into v_line from public.deposit_settlement_lines where id = p_line_id;
  if not found then raise exception 'line_not_found'; end if;
  if not public.can_validate_settlement(v_line.agency_id) then raise exception 'not_allowed'; end if;
  select * into v_s from public.deposit_settlements where id = v_line.settlement_id;
  if v_s.validated_at is not null then raise exception 'settlement_validated'; end if;
  if p_action not in ('adjust', 'remove', 'restore', 'accept') then raise exception 'action_invalid'; end if;
  v_original := coalesce(v_line.adjusted_from, v_line.amount);

  if p_action in ('adjust', 'remove') then
    if p_reason_code is null or p_reason_code not in ('geste_commercial', 'client_fidele', 'dommage_conteste', 'erreur_detection', 'autre') then raise exception 'reason_required'; end if;
    if p_reason_code = 'autre' and (v_text is null or length(v_text) < 3) then raise exception 'reason_text_required'; end if;
  end if;

  if p_action = 'adjust' then
    if p_amount is null or p_amount < 0 then raise exception 'amount_invalid'; end if;
    -- Le client ne paie jamais plus que le montant calculé (barème signé, carburant, retard… tels que le serveur les a calculés).
    if p_amount > v_original then raise exception 'amount_above_computed'; end if;
    update public.deposit_settlement_lines
       set adjusted_from = case when p_amount = v_original then null else v_original end, amount = p_amount,
           adjust_reason = case when p_amount = v_original then null else coalesce(v_text, p_reason_code) end,
           adjust_reason_code = case when p_amount = v_original then null else p_reason_code end,
           adjusted_by = case when p_amount = v_original then null else auth.uid() end, adjusted_at = case when p_amount = v_original then null else now() end
     where id = p_line_id;
  elsif p_action = 'remove' then
    update public.deposit_settlement_lines
       set enabled = false, removed = true, removed_by = auth.uid(), removed_at = now(), removed_reason_code = p_reason_code, enabled_reason = coalesce(v_text, p_reason_code)
     where id = p_line_id;
  elsif p_action = 'accept' then
    -- « Accepter » : revenir au montant calculé (et remettre la ligne si elle avait été retirée). Une ligne incertaine (départ non prouvé) s'active par « restore », avec une raison.
    if v_line.uncertain and not v_line.removed and not v_line.enabled then raise exception 'enable_reason_required'; end if;
    update public.deposit_settlement_lines
       set amount = v_original, adjusted_from = null, adjust_reason = null, adjust_reason_code = null, adjusted_by = null, adjusted_at = null,
           enabled = true, removed = false, removed_by = null, removed_at = null, removed_reason_code = null
     where id = p_line_id;
  else
    -- Remettre une ligne retirée, ou activer une ligne incertaine (départ non prouvé) : raison obligatoire dans ce dernier cas.
    if v_line.uncertain and not v_line.removed and (v_text is null or length(v_text) < 3) then raise exception 'enable_reason_required'; end if;
    update public.deposit_settlement_lines
       set enabled = true, removed = false, removed_by = null, removed_at = null, removed_reason_code = null, enabled_reason = coalesce(v_text, enabled_reason)
     where id = p_line_id;
  end if;
  perform public.recalc_settlement(v_line.settlement_id);

  select id into v_insp from public.inspections where rental_id = v_s.rental_id and type::text = 'retour' order by created_at desc limit 1;
  if v_insp is not null then
    perform public.audit_inspection(v_insp, 'settlement_line_' || p_action,
      jsonb_build_object('line_id', p_line_id, 'kind', v_line.kind, 'label', v_line.label, 'from', v_original, 'to', case p_action when 'adjust' then p_amount when 'remove' then 0 else v_original end,
                         'previous_amount', v_line.amount, 'reason_code', p_reason_code, 'reason_text', v_text, 'actor', public.member_display_name(v_line.agency_id, auth.uid())));
  end if;
end;
$$;
revoke all on function public.settlement_line_action(uuid, text, numeric, text, text) from public, anon;
grant execute on function public.settlement_line_action(uuid, text, numeric, text, text) to authenticated;

-- Anciennes fonctions (propriétaire et responsable) : même règles, via la fonction ci-dessus (raison « autre » + texte).
create or replace function public.adjust_settlement_line(p_line_id uuid, p_amount numeric, p_reason text)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  perform public.settlement_line_action(p_line_id, 'adjust', p_amount, 'autre', p_reason);
end;
$$;
create or replace function public.set_settlement_line_enabled(p_line_id uuid, p_enabled boolean, p_reason text)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  perform public.settlement_line_action(p_line_id, case when p_enabled then 'restore' else 'remove' end, null, case when p_enabled then null else 'autre' end, p_reason);
end;
$$;

-- La validation (même faite par un employé) écrit la restitution et le reste à payer : ce n'est pas un encaissement. Les gardes « employé » laissent passer ce traitement du système.
CREATE OR REPLACE FUNCTION public.guard_employee_payments()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_agency uuid := case when TG_OP = 'DELETE' then OLD.agency_id else NEW.agency_id end;
begin
  if auth.uid() is null or coalesce(current_setting('m3ak.system', true), '') = '1' or public.is_agency_manager(v_agency) then return case when TG_OP = 'DELETE' then OLD else NEW end; end if;
  if (public.get_departure_policy(v_agency)).employees_can_collect then return case when TG_OP = 'DELETE' then OLD else NEW end; end if;
  raise exception 'employee_collect_not_allowed';
end;
$function$;

CREATE OR REPLACE FUNCTION public.guard_employee_deposits()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  if auth.uid() is null or coalesce(current_setting('m3ak.system', true), '') = '1' or public.is_agency_manager(NEW.agency_id) then return NEW; end if;
  if (public.get_departure_policy(NEW.agency_id)).employees_can_collect then return NEW; end if;
  if NEW.montant_bloque is distinct from OLD.montant_bloque or NEW.montant_retenu is distinct from OLD.montant_retenu
     or NEW.montant_restitue is distinct from OLD.montant_restitue or NEW.statut is distinct from OLD.statut then
    raise exception 'employee_collect_not_allowed';
  end if;
  return NEW;
end;
$function$;

-- ------------------------------------------------------------------ signature du client et validation (définitive)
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
  if not public.can_validate_settlement(v_agency) then raise exception 'not_allowed'; end if;
  if p_signature_sha256 !~ '^[0-9a-f]{64}$' or length(coalesce(p_signature_path, '')) < 3 then raise exception 'signature_invalid'; end if;
  update public.deposit_settlements set client_signature_path = p_signature_path, client_signature_sha256 = p_signature_sha256, client_signed_at = now() where id = p_settlement_id;
end;
$$;

create or replace function public.set_settlement_report(p_settlement_id uuid, p_path text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_s public.deposit_settlements%rowtype;
begin
  select * into v_s from public.deposit_settlements where id = p_settlement_id;
  if not found then raise exception 'settlement_not_found'; end if;
  if not public.can_validate_settlement(v_s.agency_id) then raise exception 'not_allowed'; end if;
  if v_s.report_sha256 is not null then raise exception 'report_seal_immutable'; end if;
  if length(coalesce(p_path, '')) < 3 or split_part(p_path, '/', 1) <> v_s.agency_id::text then raise exception 'report_path_invalid'; end if;
  update public.deposit_settlements set report_path = p_path where id = p_settlement_id;
end;
$$;

create or replace function public.validate_settlement(p_settlement_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_s public.deposit_settlements%rowtype;
  v_insp public.inspections%rowtype;
  v_count int;
  v_delta numeric;
  v_code text;
begin
  select * into v_s from public.deposit_settlements where id = p_settlement_id;
  if not found then raise exception 'settlement_not_found'; end if;
  if not public.can_validate_settlement(v_s.agency_id) then raise exception 'not_allowed'; end if;
  if v_s.validated_at is not null then raise exception 'settlement_validated'; end if;
  if v_s.client_signed_at is null then raise exception 'client_signature_required'; end if;
  select * into v_insp from public.inspections where rental_id = v_s.rental_id and type::text = 'retour' order by created_at desc limit 1;
  if not found or (not v_insp.skipped and coalesce(v_insp.etat, '') not in ('analysee', 'signee')) then raise exception 'return_inspection_required'; end if;
  perform public.recalc_settlement(p_settlement_id);
  select * into v_s from public.deposit_settlements where id = p_settlement_id;

  perform set_config('m3ak.system', '1', true);
  update public.deposits
     set montant_retenu = v_s.total_retained, montant_restitue = v_s.total_returned,
         statut = case when v_s.total_retained = 0 then 'restituee'::public.deposit_status when v_s.total_returned = 0 then 'retenue'::public.deposit_status else 'partiellement_retenue'::public.deposit_status end,
         updated_at = now()
   where id = v_s.deposit_id;
  if v_s.amount_due > 0 then
    insert into public.payments (agency_id, rental_id, montant, methode, statut) values (v_s.agency_id, v_s.rental_id, v_s.amount_due, 'especes', 'en_attente');
  end if;
  perform set_config('m3ak.system', '', true);
  update public.deposit_settlements set validated_by = auth.uid(), validated_at = now() where id = p_settlement_id;

  -- Lignes modifiées (montant réduit ou ligne retirée) : combien, de combien, et pour quelle raison principale.
  select count(*), coalesce(sum(case when removed then amount else adjusted_from - amount end), 0),
         (array_agg(coalesce(removed_reason_code, adjust_reason_code) order by (case when removed then amount else adjusted_from - amount end) desc))[1]
    into v_count, v_delta, v_code
    from public.deposit_settlement_lines where settlement_id = p_settlement_id and (removed or adjusted_from is not null);
  perform public.audit_inspection(v_insp.id, 'settlement_validated', jsonb_build_object('retained', v_s.total_retained, 'returned', v_s.total_returned, 'due', v_s.amount_due, 'modified_lines', v_count, 'reduction', v_delta,
                                                                                  'actor', public.member_display_name(v_s.agency_id, auth.uid())));
  perform public.notify_agency(v_s.agency_id, case when v_count > 0 then 'settlement_validated' else 'settlement_validated_clean' end, 'rental', case when v_count > 0 then 'warning' else 'info' end,
    public.notification_rental_context(v_s.rental_id) || jsonb_build_object('name', coalesce(public.member_display_name(v_s.agency_id, auth.uid()), '—'), 'amount', v_s.total_retained, 'count', v_count, 'delta', v_delta, 'reason', v_code),
    null, 'managers', 'rental', v_s.rental_id, 'settlement_validated:' || v_s.rental_id::text);
end;
$$;
revoke all on function public.validate_settlement(uuid) from public, anon;
grant execute on function public.validate_settlement(uuid) to authenticated;

-- Constat de retour par un employé : le propriétaire n'est prévenu « à valider » que si l'employé ne peut PAS valider lui-même (sinon il est prévenu une fois la retenue validée).
CREATE OR REPLACE FUNCTION public.validate_inspection_state(p_inspection_id uuid)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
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
  if v_insp.type::text = 'retour' and v_insp.rental_id is not null and not public.can_validate_settlement(v_insp.agency_id) then
    perform public.notify_agency(v_insp.agency_id, 'settlement_pending', 'rental', 'warning', public.notification_rental_context(v_insp.rental_id),
      null, 'managers', 'rental', v_insp.rental_id, 'settlement_pending:' || v_insp.rental_id::text);
  end if;
  return v_created;
end;
$function$;

-- ------------------------------------------------------------------ la caution restituée est DÉFINITIVE
create or replace function public.deposit_final_guard()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if exists (select 1 from public.deposit_settlements s where s.deposit_id = OLD.id and s.validated_at is not null)
     and (NEW.montant_bloque is distinct from OLD.montant_bloque or NEW.montant_retenu is distinct from OLD.montant_retenu
          or NEW.montant_restitue is distinct from OLD.montant_restitue or NEW.statut is distinct from OLD.statut) then
    raise exception 'deposit_final';
  end if;
  -- Une fois la retenue calculée, le montant bloqué (ce qui a été encaissé au départ) ne bouge plus, sauf par le propriétaire ou le responsable.
  if NEW.montant_bloque is distinct from OLD.montant_bloque and auth.uid() is not null and coalesce(current_setting('m3ak.system', true), '') <> '1'
     and not public.is_agency_manager(OLD.agency_id) and exists (select 1 from public.deposit_settlements s where s.deposit_id = OLD.id) then
    raise exception 'deposit_locked';
  end if;
  return NEW;
end;
$$;
drop trigger if exists trg_deposit_final on public.deposits;
create trigger trg_deposit_final before update on public.deposits for each row execute function public.deposit_final_guard();
revoke all on function public.deposit_final_guard() from public, anon;

-- Réglage « Les employés peuvent valider la retenue » : propriétaire seulement. Si l'agence n'a pas encore de ligne de règles de départ, on la crée avec les valeurs
-- ACTUELLES (celles que get_departure_policy renvoie) pour ne rien changer d'autre.
create or replace function public.set_employees_can_validate_retenue(p_agency_id uuid, p_value boolean)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if public.agency_role_of(p_agency_id) is distinct from 'owner' then raise exception 'not_allowed'; end if;
  insert into public.agency_departure_policies select (public.get_departure_policy(p_agency_id)).* on conflict (agency_id) do nothing;
  update public.agency_departure_policies set employees_can_validate_retenue = coalesce(p_value, true), updated_by = auth.uid(), updated_at = now() where agency_id = p_agency_id;
  perform public.audit_event(p_agency_id, 'employees_can_validate_retenue', 'réglage', jsonb_build_object('value', coalesce(p_value, true)));
end;
$$;
revoke all on function public.set_employees_can_validate_retenue(uuid, boolean) from public, anon;
grant execute on function public.set_employees_can_validate_retenue(uuid, boolean) to authenticated;
