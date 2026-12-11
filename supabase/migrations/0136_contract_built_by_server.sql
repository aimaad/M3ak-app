-- 0136 : le contrat est TOUJOURS fabriqué complet par le serveur (prix total, caution, annexe « Tarifs en cas de dommage »),
-- quel que soit l'utilisateur ; la lecture des montants du contrat suit ensuite la règle normale.
--   * departure_tariff_full : barème figé complet (interne, non appelable) ; get_departure_tariff le masque pour qui ne voit rien.
--   * déclencheur contracts_server_values : à la création, prix_total / caution_montant / annexe viennent de la base, jamais de l'appareil.
--   * contracts_v : montants du contrat masqués (prix, caution, annexe) sauf can_see_amounts ; la table n'est plus lisible sur ces colonnes.
--   * contract_for_signing : SEULE exception : contrat COMPLET tant qu'il n'est pas signé (« mode client » sur le téléphone de l'employé).
--     Une fois signé, la fonction refuse : retour à la règle normale.

create or replace function public.departure_tariff_full(p_rental_id uuid)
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
begin
  select * into v_rental from public.rentals where id = p_rental_id;
  if not found then raise exception 'forbidden'; end if;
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
    'category', v_snap.vehicle_category, 'coefficient', v_snap.coefficient, 'sha256', v_snap.sha256, 'locked', v_snap.locked_at is not null,
    'rows', (select coalesce(jsonb_agg(jsonb_build_object('zone_group', e ->> 'zone_group', 'family', e ->> 'family', 'severity', e ->> 'severity',
                       'base', (e ->> 'amount')::numeric, 'amount', public.round50((e ->> 'amount')::numeric * v_snap.coefficient)) order by e ->> 'zone_group', e ->> 'family', e ->> 'severity'), '[]'::jsonb)
               from jsonb_array_elements(v_snap.rows) e));
end;
$$;
revoke all on function public.departure_tariff_full(uuid) from public, anon, authenticated;

create or replace function public.get_departure_tariff(p_rental_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_agency uuid;
  v_visible boolean;
  v_full jsonb;
begin
  select agency_id into v_agency from public.rentals where id = p_rental_id;
  if v_agency is null or not public.is_agency_member(v_agency) then raise exception 'forbidden'; end if;
  v_visible := public.can_see_amounts(v_agency) or public.can_validate_settlement(v_agency);
  v_full := public.departure_tariff_full(p_rental_id);
  if v_visible then return v_full || jsonb_build_object('visible', true); end if;
  return jsonb_build_object(
    'category', v_full -> 'category', 'coefficient', null, 'sha256', v_full -> 'sha256', 'locked', v_full -> 'locked', 'visible', false,
    'rows', (select coalesce(jsonb_agg(e - 'base' - 'amount' || jsonb_build_object('base', null, 'amount', null)), '[]'::jsonb) from jsonb_array_elements(v_full -> 'rows') e));
end;
$$;
revoke all on function public.get_departure_tariff(uuid) from public, anon;
grant execute on function public.get_departure_tariff(uuid) to authenticated;

-- ------------------------------------------------------------------ valeurs du contrat imposées par le serveur
create or replace function public.contracts_server_values()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_r public.rentals%rowtype;
  v_t jsonb;
begin
  if TG_OP = 'INSERT' then
    select * into v_r from public.rentals where id = NEW.rental_id;
    if not found then raise exception 'rental_not_found'; end if;
    v_t := public.departure_tariff_full(NEW.rental_id);
    NEW.prix_total := v_r.prix_total;
    NEW.caution_montant := v_r.caution_montant;
    NEW.snapshot_values := coalesce(NEW.snapshot_values, '{}'::jsonb) || jsonb_build_object('tarif_dommages_depart',
      jsonb_build_object('c', v_t ->> 'category', 'k', (v_t ->> 'coefficient')::numeric, 'h', left(v_t ->> 'sha256', 12),
        'r', (select coalesce(jsonb_agg(jsonb_build_array(e ->> 'zone_group', e ->> 'family', e ->> 'severity', (e ->> 'amount')::numeric) order by e ->> 'zone_group', e ->> 'family', e ->> 'severity'), '[]'::jsonb)
              from jsonb_array_elements(v_t -> 'rows') e))::text);
  elsif OLD.client_signed_at is null and OLD.statut not in ('signe', 'en_cours', 'cloture') then
    -- Après la création, l'appareil ne peut plus changer ces trois valeurs
    -- (une fois signé, le verrou existant refuse la modification).
    NEW.prix_total := OLD.prix_total;
    NEW.caution_montant := OLD.caution_montant;
    if OLD.snapshot_values ? 'tarif_dommages_depart' then
      NEW.snapshot_values := coalesce(NEW.snapshot_values, '{}'::jsonb) || jsonb_build_object('tarif_dommages_depart', OLD.snapshot_values -> 'tarif_dommages_depart');
    end if;
  end if;
  return NEW;
end;
$$;
revoke all on function public.contracts_server_values() from public, anon, authenticated;
drop trigger if exists trg_contracts_server_values on public.contracts;
create trigger trg_contracts_server_values before insert or update on public.contracts
  for each row execute function public.contracts_server_values();

-- ------------------------------------------------------------------ lecture : vue masquée + colonnes de montant retirées de la table
do $$
declare
  v_all text;
  v_open text;
begin
  select string_agg(quote_ident(column_name), ', ' order by ordinal_position) into v_all
    from information_schema.columns where table_schema = 'public' and table_name = 'contracts' and column_name not in ('prix_total', 'caution_montant', 'snapshot_values');
  select string_agg('c.' || quote_ident(column_name), ', ' order by ordinal_position) into v_open
    from information_schema.columns where table_schema = 'public' and table_name = 'contracts' and column_name not in ('prix_total', 'caution_montant', 'snapshot_values');
  execute 'revoke select on public.contracts from authenticated, anon, public';
  execute format('grant select (%s) on public.contracts to authenticated', v_all);
  execute format($v$create or replace view public.contracts_v with (security_barrier = true) as
    select %s,
      public.can_see_amounts(c.agency_id) as amounts_visible,
      case when public.can_see_amounts(c.agency_id) then c.prix_total end as prix_total,
      case when public.can_see_amounts(c.agency_id) then c.caution_montant end as caution_montant,
      case when public.can_see_amounts(c.agency_id) then c.snapshot_values else c.snapshot_values - 'tarif_dommages_depart' end as snapshot_values
    from public.contracts c
    where public.is_agency_member(c.agency_id)$v$, v_open);
end $$;
revoke all on public.contracts_v from public, anon;
grant select on public.contracts_v to authenticated;

-- Mode client : le contrat complet (prix, caution, annexe) tant qu'il n'est pas signé. Refusé ensuite.
create or replace function public.contract_for_signing(p_contract_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_c public.contracts%rowtype;
begin
  select * into v_c from public.contracts where id = p_contract_id;
  if not found or not public.is_agency_member(v_c.agency_id) then raise exception 'forbidden'; end if;
  if v_c.statut::text not in ('preparation', 'pret_a_signer') then raise exception 'contract_already_signed'; end if;
  return to_jsonb(v_c);
end;
$$;
revoke all on function public.contract_for_signing(uuid) from public, anon;
grant execute on function public.contract_for_signing(uuid) to authenticated;

-- L'outil du chat lit la vue masquée.
create or replace function public.chat_tool_contracts(p_status text default null, p_from timestamptz default null, p_to timestamptz default null, p_search text default null)
returns jsonb
language sql
stable
security invoker
set search_path = public
as $$
  select jsonb_build_object(
    'by_status', coalesce((select jsonb_object_agg(s.statut, s.n) from (select c.statut::text as statut, count(*) as n from public.contracts_v c group by c.statut) s), '{}'::jsonb),
    'contracts', coalesce((
      select jsonb_agg(row_to_json(t) order by t.created_at desc)
      from (
        select c.rental_id, c.numero as number, c.statut::text as status, c.customer_nom as customer,
               trim(c.vehicle_marque || ' ' || c.vehicle_modele) as vehicle, c.vehicle_immatriculation as plate,
               c.date_debut_prevue as start, c.date_fin_prevue as "end", c.prix_total as total_price,
               c.signed_at, (c.client_signature_path is not null) as client_signed, (c.agency_signature_path is not null) as agency_signed,
               c.created_at
        from public.contracts_v c
        where (public.chat_clean(p_status) is null or c.statut::text = public.chat_clean(p_status))
          and (p_from is null or c.date_debut_prevue >= p_from)
          and (p_to is null or c.date_debut_prevue < p_to)
          and (public.chat_clean(p_search) is null
               or c.customer_nom ilike '%' || public.chat_clean(p_search) || '%'
               or c.vehicle_immatriculation ilike '%' || public.chat_clean(p_search) || '%'
               or (c.vehicle_marque || ' ' || c.vehicle_modele) ilike '%' || public.chat_clean(p_search) || '%'
               or c.numero ilike '%' || public.chat_clean(p_search) || '%')
        order by c.created_at desc
        limit 30
      ) t
    ), '[]'::jsonb));
$$;
revoke all on function public.chat_tool_contracts(text, timestamptz, timestamptz, text) from public, anon;
grant execute on function public.chat_tool_contracts(text, timestamptz, timestamptz, text) to authenticated;
