-- M3ak — droit « Modifier les montants » appliqué côté serveur.
--
-- Règles (décidées par le propriétaire) :
--   * Le propriétaire modifie toujours tout. Responsable / employé : seulement si can_edit_amounts(agence) (qui suppose can_see_amounts).
--   * Plus aucune écriture directe (UPDATE) des colonnes de prix / montant pour `authenticated` sur rentals, payments, deposits.
--   * Toute modification de prix passe par une fonction serveur qui vérifie can_edit_amounts et note dans l'historique
--     (audit_event) : qui, quoi, ancien prix, nouveau prix ; l'heure est celle du serveur.
--   * Tables de tarifs (véhicules, équipements, dommages, coefficients, pénalités) : un déclencheur « appelant » refuse
--     toute modification de montant venant d'un compte connecté sans droit, et un déclencheur d'audit écrit l'historique.
--   * La validation de retenue de caution garde son propre réglage (can_validate_settlement).
--
-- Erreur claire renvoyée : « amounts_edit_not_allowed ».

-- ------------------------------------------------------------------ 1. location : prix modifiables seulement avec le droit
create or replace function public.guard_rental_employee_pricing()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_changed boolean := false;
begin
  if auth.uid() is null or coalesce(current_setting('m3ak.system', true), '') = '1' then return NEW; end if;
  if public.agency_role_of(NEW.agency_id) is null then return NEW; end if;
  if public.can_edit_amounts(NEW.agency_id) then return NEW; end if;

  if TG_OP = 'INSERT' then
    v_changed := coalesce(NEW.remise_montant, 0) <> 0 or coalesce(NEW.frais_supplementaires, 0) <> 0
      or nullif(btrim(coalesce(NEW.remise_libelle, '')), '') is not null
      or nullif(btrim(coalesce(NEW.frais_libelle, '')), '') is not null;
  elsif NEW.remise_montant is distinct from OLD.remise_montant
     or NEW.frais_supplementaires is distinct from OLD.frais_supplementaires
     or NEW.remise_libelle is distinct from OLD.remise_libelle
     or NEW.frais_libelle is distinct from OLD.frais_libelle
     or NEW.caution_montant is distinct from OLD.caution_montant
     or NEW.acompte_prevu is distinct from OLD.acompte_prevu
     or NEW.acompte_paye is distinct from OLD.acompte_paye then
    v_changed := true;
  elsif (NEW.prix_total is distinct from OLD.prix_total or NEW.sous_total is distinct from OLD.sous_total
         or NEW.prix_jour_applique is distinct from OLD.prix_jour_applique or NEW.duree_jours is distinct from OLD.duree_jours)
        and NEW.date_debut_prevue is not distinct from OLD.date_debut_prevue
        and NEW.date_fin_prevue is not distinct from OLD.date_fin_prevue
        and NEW.accessoires_total is not distinct from OLD.accessoires_total then
    v_changed := true;  -- prix changé sans donnée de calcul : écriture directe
  elsif NEW.accessoires_total is distinct from OLD.accessoires_total and pg_trigger_depth() <= 1 then
    v_changed := true;  -- écriture directe du total des accessoires
  end if;
  if v_changed then raise exception 'amounts_edit_not_allowed'; end if;
  return NEW;
end;
$$;

-- ------------------------------------------------------------------ 2. plus d'UPDATE direct des colonnes de montant
do $$
declare
  v_cols text;
begin
  -- rentals
  revoke update on public.rentals from authenticated;
  select string_agg(quote_ident(column_name), ', ') into v_cols
  from information_schema.columns
  where table_schema = 'public' and table_name = 'rentals'
    and column_name not in ('prix_total','caution_montant','prix_jour_applique','sous_total','accessoires_total',
                            'frais_supplementaires','remise_montant','remise_libelle','frais_libelle','acompte_prevu','acompte_paye');
  execute format('grant update (%s) on public.rentals to authenticated', v_cols);

  -- payments
  revoke update on public.payments from authenticated;
  select string_agg(quote_ident(column_name), ', ') into v_cols
  from information_schema.columns
  where table_schema = 'public' and table_name = 'payments' and column_name <> 'montant';
  execute format('grant update (%s) on public.payments to authenticated', v_cols);

  -- deposits
  revoke update on public.deposits from authenticated;
  select string_agg(quote_ident(column_name), ', ') into v_cols
  from information_schema.columns
  where table_schema = 'public' and table_name = 'deposits'
    and column_name not in ('montant_bloque','montant_retenu','montant_restitue');
  execute format('grant update (%s) on public.deposits to authenticated', v_cols);
end $$;

-- ------------------------------------------------------------------ 3. fonctions serveur de modification
-- Remise / frais supplémentaires (et leurs libellés) d'une location.
create or replace function public.set_rental_adjustments(
  p_rental_id uuid,
  p_frais numeric,
  p_frais_libelle text,
  p_remise numeric,
  p_remise_libelle text
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_r public.rentals%rowtype;
begin
  if auth.uid() is null or not public.can_access_rental(p_rental_id) then raise exception 'rental_not_found'; end if;
  select * into v_r from public.rentals where id = p_rental_id;
  if not public.can_edit_amounts(v_r.agency_id) then raise exception 'amounts_edit_not_allowed'; end if;
  if v_r.statut in ('terminee', 'annulee') then raise exception 'rental_not_editable'; end if;
  if coalesce(p_frais, 0) < 0 or coalesce(p_remise, 0) < 0 then raise exception 'invalid_amount'; end if;

  update public.rentals
     set frais_supplementaires = coalesce(p_frais, 0),
         frais_libelle = nullif(btrim(coalesce(p_frais_libelle, '')), ''),
         remise_montant = coalesce(p_remise, 0),
         remise_libelle = nullif(btrim(coalesce(p_remise_libelle, '')), '')
   where id = p_rental_id;  -- le prix est recalculé par le déclencheur de prix

  perform public.audit_event(v_r.agency_id, 'rental_price_changed', p_rental_id::text, jsonb_build_object(
    'changed_at', now(),
    'frais', jsonb_build_array(v_r.frais_supplementaires, coalesce(p_frais, 0)),
    'remise', jsonb_build_array(v_r.remise_montant, coalesce(p_remise, 0)),
    'prix_total_old', v_r.prix_total,
    'prix_total_new', (select prix_total from public.rentals where id = p_rental_id)));
end;
$$;

-- Régularisation manuelle d'une caution (ancien écran) : droit de validation de retenue, pas « modifier les montants ».
create or replace function public.resolve_deposit_manual(
  p_deposit_id uuid,
  p_retenu numeric,
  p_restitue numeric,
  p_statut text
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_d public.deposits%rowtype;
begin
  if auth.uid() is null then raise exception 'deposit_not_found'; end if;
  select * into v_d from public.deposits where id = p_deposit_id;
  if not found or not public.can_access_rental(v_d.rental_id) then raise exception 'deposit_not_found'; end if;
  if not (public.can_validate_settlement(v_d.agency_id) or public.can_edit_amounts(v_d.agency_id)) then
    raise exception 'amounts_edit_not_allowed';
  end if;
  if coalesce(p_retenu, 0) < 0 or coalesce(p_restitue, 0) < 0 then raise exception 'invalid_amount'; end if;

  update public.deposits
     set montant_retenu = coalesce(p_retenu, 0), montant_restitue = coalesce(p_restitue, 0), statut = p_statut::public.deposit_status
   where id = p_deposit_id;

  perform public.audit_event(v_d.agency_id, 'deposit_manual_resolution', p_deposit_id::text, jsonb_build_object(
    'changed_at', now(),
    'retenu', jsonb_build_array(v_d.montant_retenu, coalesce(p_retenu, 0)),
    'restitue', jsonb_build_array(v_d.montant_restitue, coalesce(p_restitue, 0)),
    'statut', jsonb_build_array(v_d.statut, p_statut)));
end;
$$;

revoke all on function public.set_rental_adjustments(uuid, numeric, text, numeric, text) from public, anon;
revoke all on function public.resolve_deposit_manual(uuid, numeric, numeric, text) from public, anon;
grant execute on function public.set_rental_adjustments(uuid, numeric, text, numeric, text) to authenticated;
grant execute on function public.resolve_deposit_manual(uuid, numeric, numeric, text) to authenticated;

-- ------------------------------------------------------------------ 4. tables de tarifs : garde + historique
-- Déclencheur « appelant » : il voit current_user = 'authenticated' pour une écriture directe d'un compte connecté ;
-- les fonctions serveur (propriétaire de la base) et le système ne sont pas concernés.
create or replace function public.guard_amount_columns()
returns trigger
language plpgsql
set search_path = public
as $$
declare
  v_col text;
  v_new jsonb;
  v_old jsonb;
  v_agency uuid;
begin
  if current_user <> 'authenticated' or auth.uid() is null or coalesce(current_setting('m3ak.system', true), '') = '1' then
    return coalesce(NEW, OLD);
  end if;
  v_new := to_jsonb(coalesce(NEW, OLD));
  v_agency := (v_new ->> 'agency_id')::uuid;
  if TG_OP = 'UPDATE' then
    v_old := to_jsonb(OLD);
    foreach v_col in array TG_ARGV[2:] loop
      if (v_new -> v_col) is distinct from (v_old -> v_col) then
        if not public.can_edit_amounts(v_agency) then raise exception 'amounts_edit_not_allowed'; end if;
        exit;
      end if;
    end loop;
  elsif TG_ARGV[1] = 'pure' then
    -- tables de tarifs pures : ajout / suppression d'une ligne de prix = modification de prix
    if not public.can_edit_amounts(v_agency) then raise exception 'amounts_edit_not_allowed'; end if;
  end if;
  return coalesce(NEW, OLD);
end;
$$;

-- Historique : qui a changé quoi (ancien, nouveau). Définer : écrit même si l'appelant n'a pas accès au journal.
create or replace function public.audit_amount_columns()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_col text;
  v_new jsonb;
  v_old jsonb;
  v_diff jsonb := '{}'::jsonb;
begin
  v_new := to_jsonb(coalesce(NEW, OLD));
  if TG_OP = 'UPDATE' then
    v_old := to_jsonb(OLD);
    foreach v_col in array TG_ARGV[2:] loop
      if (v_new -> v_col) is distinct from (v_old -> v_col) then
        v_diff := v_diff || jsonb_build_object(v_col, jsonb_build_array(v_old -> v_col, v_new -> v_col));
      end if;
    end loop;
    if v_diff = '{}'::jsonb then return NEW; end if;
  elsif TG_OP = 'INSERT' then
    v_diff := jsonb_build_object('inserted', v_new);
  else
    v_diff := jsonb_build_object('deleted', to_jsonb(OLD));
  end if;
  perform public.audit_event((v_new ->> 'agency_id')::uuid, 'amount_changed', TG_TABLE_NAME || ':' || coalesce(v_new ->> 'id', ''),
    jsonb_build_object('changed_at', now(), 'changes', v_diff));
  return coalesce(NEW, OLD);
end;
$$;

revoke all on function public.guard_amount_columns() from public, anon;
revoke all on function public.audit_amount_columns() from public, anon;

do $$
declare
  t record;
begin
  for t in
    select * from (values
      ('vehicles',                    'prix_jour,prix_semaine,prix_mois',  false),
      ('agency_equipment',            'price,daily_price',                 false),
      ('agency_inspection_settings',  'late_fee_per_hour,fuel_price_per_litre', false),
      ('agency_category_coefficients','coefficient',                       false),
      ('damage_tariff',               'amount',                            true),
      ('equipment_prices',            'amount',                            true),
      ('vehicle_equipment_prices',    'amount',                            true)
    ) as x(tbl, cols, pure)
  loop
    if to_regclass('public.' || t.tbl) is null then continue; end if;
    execute format('drop trigger if exists trg_guard_amount_columns on public.%I', t.tbl);
    execute format('drop trigger if exists trg_audit_amount_columns on public.%I', t.tbl);
    execute format('create trigger trg_guard_amount_columns before insert or update or delete on public.%I for each row execute function public.guard_amount_columns(%L, %L, %s)',
      t.tbl, 'x', case when t.pure then 'pure' else 'cols' end,
      (select string_agg(quote_literal(c), ', ') from unnest(string_to_array(t.cols, ',')) c));
    execute format('create trigger trg_audit_amount_columns after insert or update or delete on public.%I for each row execute function public.audit_amount_columns(%L, %L, %s)',
      t.tbl, 'x', 'x', (select string_agg(quote_literal(c), ', ') from unnest(string_to_array(t.cols, ',')) c));
  end loop;
end $$;
