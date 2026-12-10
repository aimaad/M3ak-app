-- M3ak — suite de 0127 : les fonctions qui lisaient les colonnes de montant en tant qu'utilisateur sont corrigées.
--
--  * complete_rental_with_contract (clôture du retour) passe en SECURITY DEFINER, search_path figé, et vérifie d'abord l'accès à la location (même règle que les tables).
--  * Les outils du chat (chat_tool_finance, chat_tool_customer_history, chat_tool_fleet_stats) lisent les VUES rentals_v / payments_v / deposits_v :
--    sans le droit de voir les montants, ils reçoivent NULL (et jamais le montant). Exécution refusée à public et anon.

CREATE OR REPLACE FUNCTION public.complete_rental_with_contract(p_rental_id uuid, p_contract_id uuid, p_km_retour integer, p_carburant_retour integer, p_etat_retour vehicle_condition, p_accessoires_retour jsonb, p_observations_retour text, p_retard_minutes integer, p_frais_retard_propose numeric, p_frais_carburant_propose numeric, p_frais_justification text, p_appliquer_frais boolean)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_rental record;
  v_contract record;
  v_vehicle_statut public.vehicle_status;
begin
  -- Fonction à droits élevés : l'accès à la location est contrôlé ici (mêmes règles que les tables, branches comprises), pas par les droits de l'appelant.
  if auth.uid() is null or not public.can_access_rental(p_rental_id) then
    raise exception 'rental_not_found';
  end if;
  select id, vehicle_id, statut, frais_supplementaires into v_rental from public.rentals where id = p_rental_id;
  if v_rental is null then
    raise exception 'rental_not_found';
  end if;
  if v_rental.statut <> 'en_cours' then
    raise exception 'rental_return_already_recorded_or_invalid_state: %', v_rental.statut;
  end if;

  select id, statut into v_contract from public.contracts where id = p_contract_id and rental_id = p_rental_id;
  if v_contract is null then
    raise exception 'contract_not_found_for_rental';
  end if;
  if v_contract.statut <> 'en_cours' then
    raise exception 'contract_not_in_progress: %', v_contract.statut;
  end if;

  update public.rentals
  set
    statut = 'terminee',
    date_retour_reel = now(),
    km_retour = p_km_retour,
    carburant_retour = p_carburant_retour,
    frais_supplementaires = case
      when p_appliquer_frais then coalesce(v_rental.frais_supplementaires, 0) + coalesce(p_frais_retard_propose, 0) + coalesce(p_frais_carburant_propose, 0)
      else v_rental.frais_supplementaires
    end
  where id = p_rental_id;

  -- Ne jamais écraser un véhicule déjà en maintenance/indisponible : le
  -- retour ne doit pas le rendre "disponible" ou "à inspecter" par-dessus
  -- une immobilisation déjà en place.
  -- Changement de statut fait par le retour lui-même (en_location → à inspecter) : le verrou « pas de changement manuel » ne doit pas le bloquer.
  perform set_config('m3ak.system_status_change', '1', true);
  select statut into v_vehicle_statut from public.vehicles where id = v_rental.vehicle_id;
  if v_vehicle_statut not in ('maintenance', 'indisponible') then
    -- Inspection de retour DÉJÀ faite (le parcours de retour l'exige avant la clôture) : la voiture est disponible. Sinon (inspection passée ou jamais faite) : à inspecter.
    update public.vehicles set statut = case when exists (select 1 from public.inspections i where i.rental_id = p_rental_id and i.type::text = 'retour' and not coalesce(i.skipped, false)
                                                                   and ((i.version = 2 and i.etat in ('analysee', 'signee')) or (i.version = 1 and i.statut::text in ('terminee', 'validee')))) then 'disponible'::public.vehicle_status else 'a_inspecter'::public.vehicle_status end, kilometrage = p_km_retour where id = v_rental.vehicle_id;
  else
    update public.vehicles set kilometrage = p_km_retour where id = v_rental.vehicle_id;
  end if;
  perform set_config('m3ak.system_status_change', '', true);

  update public.contracts
  set
    statut = 'cloture',
    etat_retour = p_etat_retour,
    accessoires_retour = p_accessoires_retour,
    observations_retour = p_observations_retour,
    retard_minutes = p_retard_minutes,
    frais_retard_propose = p_frais_retard_propose,
    frais_carburant_propose = p_frais_carburant_propose,
    frais_justification = p_frais_justification,
    frais_appliques = p_appliquer_frais
  where id = p_contract_id;
end;
$function$;
revoke all on function public.complete_rental_with_contract(uuid, uuid, int, int, public.vehicle_condition, jsonb, text, int, numeric, numeric, text, boolean) from public, anon;
grant execute on function public.complete_rental_with_contract(uuid, uuid, int, int, public.vehicle_condition, jsonb, text, int, numeric, numeric, text, boolean) to authenticated;

CREATE OR REPLACE FUNCTION public.chat_tool_finance(p_from timestamp with time zone DEFAULT NULL::timestamp with time zone, p_to timestamp with time zone DEFAULT NULL::timestamp with time zone)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE
 SET search_path TO 'public'
AS $function$
declare
  v_from timestamptz := coalesce(p_from, date_trunc('month', now()));
  v_to timestamptz := coalesce(p_to, now());
  v_result jsonb;
begin
  if not public.chat_is_owner() then
    return jsonb_build_object('error', 'owner_only');
  end if;

  select jsonb_build_object(
    'period_from', v_from,
    'period_to', v_to,
    'collected', coalesce((
      select sum(p.montant) from public.payments_v p join public.rentals_v r on r.id = p.rental_id
      where p.statut::text = 'paye' and p.date_paiement >= v_from and p.date_paiement < v_to), 0),
    'pending_payments', coalesce((
      select sum(p.montant) from public.payments_v p join public.rentals_v r on r.id = p.rental_id
      where p.statut::text = 'en_attente'), 0),
    'refunded', coalesce((
      select sum(p.montant) from public.payments_v p join public.rentals_v r on r.id = p.rental_id
      where p.statut::text = 'rembourse' and p.date_paiement >= v_from and p.date_paiement < v_to), 0),
    'booked_revenue', coalesce((
      select sum(r.prix_total) from public.rentals_v r
      where r.statut::text <> 'annulee' and r.date_debut_prevue >= v_from and r.date_debut_prevue < v_to), 0),
    'unpaid_total', coalesce((select sum(u.balance) from (
      select r.prix_total - coalesce((select sum(p.montant) from public.payments_v p where p.rental_id = r.id and p.statut::text = 'paye'), 0) as balance
      from public.rentals_v r where r.statut::text in ('en_cours', 'terminee') and r.prix_total is not null) u where u.balance > 0), 0),
    'unpaid_rentals', coalesce((select jsonb_agg(row_to_json(t) order by t.balance desc) from (
      select r.id as rental_id, c.nom_complet as customer, trim(v.marque || ' ' || v.modele) as vehicle, v.immatriculation as plate,
             r.statut::text as status, r.prix_total as total_price,
             r.prix_total - coalesce((select sum(p.montant) from public.payments_v p where p.rental_id = r.id and p.statut::text = 'paye'), 0) as balance
      from public.rentals_v r
      join public.customers c on c.id = r.customer_id
      join public.vehicles v on v.id = r.vehicle_id
      where r.statut::text in ('en_cours', 'terminee') and r.prix_total is not null
        and r.prix_total - coalesce((select sum(p.montant) from public.payments_v p where p.rental_id = r.id and p.statut::text = 'paye'), 0) > 0
      order by 7 desc
      limit 15) t), '[]'::jsonb),
    'deposits', jsonb_build_object(
      'currently_blocked', coalesce((select sum(d.montant_bloque - d.montant_retenu - d.montant_restitue) from public.deposits_v d
        join public.rentals_v r on r.id = d.rental_id where d.statut::text in ('bloquee', 'partiellement_retenue')), 0),
      'retained_in_period', coalesce((select sum(d.montant_retenu) from public.deposits_v d
        join public.rentals_v r on r.id = d.rental_id where d.montant_retenu > 0 and d.updated_at >= v_from and d.updated_at < v_to), 0),
      'retained_total', coalesce((select sum(d.montant_retenu) from public.deposits_v d join public.rentals_v r on r.id = d.rental_id), 0)
    )
  ) into v_result;
  return v_result;
end;
$function$;
revoke all on function public.chat_tool_finance(p_from timestamp with time zone, p_to timestamp with time zone) from public, anon;
grant execute on function public.chat_tool_finance(p_from timestamp with time zone, p_to timestamp with time zone) to authenticated;

CREATE OR REPLACE FUNCTION public.chat_tool_customer_history(p_customer text)
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO 'public'
AS $function$
  select coalesce(jsonb_agg(row_to_json(t) order by t.start desc), '[]'::jsonb)
  from (
    select c.nom_complet as customer, c.telephone as phone, r.id as rental_id, r.numero, r.statut::text as status,
           trim(v.marque || ' ' || v.modele) as vehicle, v.immatriculation as plate,
           r.date_debut_prevue as start, r.date_fin_prevue as "end", r.prix_total as total_price,
           coalesce((select sum(p.montant) from public.payments_v p where p.rental_id = r.id and p.statut::text = 'paye'), 0) as paid
    from public.customers c
    join public.rentals_v r on r.customer_id = c.id
    join public.vehicles v on v.id = r.vehicle_id
    where public.chat_clean(p_customer) is not null
      and (c.nom_complet ilike '%' || public.chat_clean(p_customer) || '%' or c.telephone ilike '%' || public.chat_clean(p_customer) || '%')
    order by r.date_debut_prevue desc
    limit 20
  ) t;
$function$;
revoke all on function public.chat_tool_customer_history(p_customer text) from public, anon;
grant execute on function public.chat_tool_customer_history(p_customer text) to authenticated;

CREATE OR REPLACE FUNCTION public.chat_tool_fleet_stats(p_from timestamp with time zone DEFAULT NULL::timestamp with time zone, p_to timestamp with time zone DEFAULT NULL::timestamp with time zone)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE
 SET search_path TO 'public'
AS $function$
declare
  v_to timestamptz := coalesce(p_to, now());
  v_from timestamptz := coalesce(p_from, v_to - interval '30 days');
  v_days numeric := greatest(extract(epoch from (v_to - v_from)) / 86400, 1);
  v_prev_from timestamptz;
  v_owner boolean := public.chat_is_owner();
  v_result jsonb;
begin
  if v_from >= v_to then
    v_from := v_to - interval '30 days';
    v_days := 30;
  end if;
  v_prev_from := v_from - (v_to - v_from);

  with per_vehicle as (
    select v.id, trim(v.marque || ' ' || v.modele) as vehicle, v.immatriculation as plate,
           count(r.id) as rentals,
           coalesce(sum(greatest(extract(epoch from (least(r.date_fin_prevue, v_to) - greatest(r.date_debut_prevue, v_from))) / 86400, 0)), 0) as rented_days,
           coalesce(sum(r.prix_total), 0) as revenue
    from public.vehicles v
    left join public.rentals_v r on r.vehicle_id = v.id and r.statut::text <> 'annulee'
         and r.date_debut_prevue < v_to and r.date_fin_prevue > v_from
    where v.archived_at is null
    group by v.id
  ),
  ranked as (
    select vehicle, plate, rentals, round(rented_days::numeric, 1) as rented_days,
           round(least(rented_days / v_days * 100, 100)::numeric) as utilization_pct,
           case when v_owner then revenue end as revenue
    from per_vehicle
  )
  select jsonb_build_object(
    'period_from', v_from, 'period_to', v_to,
    'vehicles_count', (select count(*) from ranked),
    'most_rented', coalesce((select jsonb_agg(row_to_json(x)) from (select * from ranked order by rentals desc, rented_days desc limit 5) x), '[]'::jsonb),
    'least_used', coalesce((select jsonb_agg(row_to_json(x)) from (select * from ranked order by rentals asc, rented_days asc limit 5) x), '[]'::jsonb),
    'never_rented_in_period', (select count(*) from ranked where rentals = 0),
    'average_utilization_pct', (select coalesce(round(avg(utilization_pct)), 0) from ranked),
    'demand', jsonb_build_object(
      'rentals_started_this_period', (select count(*) from public.rentals_v r where r.statut::text <> 'annulee' and r.date_debut_prevue >= v_from and r.date_debut_prevue < v_to),
      'rentals_started_previous_period', (select count(*) from public.rentals_v r where r.statut::text <> 'annulee' and r.date_debut_prevue >= v_prev_from and r.date_debut_prevue < v_from)
    )
  ) into v_result;
  return v_result;
end;
$function$;
revoke all on function public.chat_tool_fleet_stats(p_from timestamp with time zone, p_to timestamp with time zone) from public, anon;
grant execute on function public.chat_tool_fleet_stats(p_from timestamp with time zone, p_to timestamp with time zone) to authenticated;
