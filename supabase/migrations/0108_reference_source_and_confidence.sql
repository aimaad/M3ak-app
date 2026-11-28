-- M3ak — barème de référence : colonnes « source » et « confiance » (estimation faite à partir de prix publics en ligne, et non de devis de garages).
--
--  * `source` : devis_garages | reparations_reelles | recherche_web ; `confidence` : haute | moyenne | basse. Facultatives à l'import (par défaut : devis_garages et haute).
--  * Affichage : une ligne « recherche_web » est présentée comme « Estimation BIBIP (prix publics en ligne, mois année) », jamais comme « devis de garages » ;
--    une confiance « basse » est signalée « estimation à vérifier ».
--  * « Partir du barème de référence BIBIP » (et le départ d'une nouvelle agence) ne reprennent PAS les lignes à confiance basse : la case garde le prix de l'agence,
--    la référence reste affichée à côté.

alter table public.reference_price_grid drop constraint if exists reference_price_grid_source_check;
alter table public.reference_price_grid add constraint reference_price_grid_source_check check (source in ('devis_garages', 'reparations_reelles', 'recherche_web'));
alter table public.reference_price_grid add column if not exists confidence text not null default 'haute' check (confidence in ('haute', 'moyenne', 'basse'));

CREATE OR REPLACE FUNCTION public.import_reference_prices(p_rows jsonb, p_source text DEFAULT 'devis_garages'::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  r jsonb;
  n int := 0;
  v_errors text[] := '{}';
  v_cat text; v_zone text; v_type text; v_sev text; v_rep text; v_city text;
  v_low numeric; v_med numeric; v_high numeric; v_count int; v_date date;
  v_rows jsonb := '[]'::jsonb;
  v_src text; v_conf text;
begin
  if p_source not in ('devis_garages', 'reparations_reelles', 'recherche_web') then raise exception 'import_refused: source inconnue'; end if;
  for r in select * from jsonb_array_elements(coalesce(p_rows, '[]'::jsonb)) loop
    n := n + 1;
    v_city := nullif(btrim(coalesce(r ->> 'ville', '')), '');
    v_cat := public.ref_key(r ->> 'categorie');
    v_cat := case v_cat when 'economique' then 'economique' when 'compacte' then 'compacte' when 'berline' then 'berline' when 'suv' then 'suv' when 'utilitaire' then 'utilitaire' when 'minibus' then 'minibus' when 'luxe' then 'luxe' else null end;
    v_zone := public.ref_key(r ->> 'zone');
    v_zone := case v_zone when 'portiere' then 'portiere' when 'aile' then 'portiere' when 'parechocs' then 'pare_chocs' when 'capot' then 'capot' when 'coffre' then 'capot'
                          when 'jante' then 'jante' when 'retroviseur' then 'retroviseur' when 'parebrise' then 'pare_brise' when 'siege' then 'siege' else null end;
    v_type := public.ref_key(r ->> 'type');
    v_type := case v_type when 'rayure' then 'rayure' when 'bosse' then 'bosse' when 'eclat' then 'eclat' when 'fissure' then 'fissure' when 'jantefrottee' then 'jante_frottee' when 'tache' then 'tache'
                          when 'brulure' then 'brulure' when 'piecemanquante' then 'piece_manquante' else null end;
    v_sev := public.ref_key(r ->> 'gravite');
    v_sev := case v_sev when 'legere' then 'leger' when 'leger' then 'leger' when 'moyenne' then 'modere' when 'modere' then 'modere' when 'profonde' then 'grave' when 'grave' then 'grave' else null end;
    v_rep := public.ref_key(r ->> 'reparation');
    v_rep := case v_rep when 'polish' then 'polish' when 'debosselage' then 'debosselage' when 'debosselagepeinture' then 'debosselage_peinture' when 'peintureelement' then 'peinture_element'
                          when 'peintureparechocs' then 'peinture_pare_chocs' when 'remplacementpiece' then 'remplacement_piece' when 'remplacementcoque' then 'remplacement_coque'
                          when 'remplacementretroviseur' then 'remplacement_retroviseur' when 'renovationjante' then 'renovation_jante' when 'reparationimpact' then 'reparation_impact'
                          when 'nettoyage' then 'nettoyage' when 'reparationsiege' then 'reparation_siege' else null end;
    -- Colonnes facultatives : source (par défaut celle de l'appel, « devis_garages ») et confiance (par défaut « haute »).
    v_src := coalesce(nullif(btrim(coalesce(r ->> 'source', '')), ''), p_source);
    if v_src not in ('devis_garages', 'reparations_reelles', 'recherche_web') then v_errors := v_errors || format('ligne %s : source inconnue « %s »', n, v_src); end if;
    v_conf := coalesce(nullif(lower(btrim(coalesce(r ->> 'confiance', ''))), ''), 'haute');
    if v_conf not in ('haute', 'moyenne', 'basse') then v_errors := v_errors || format('ligne %s : confiance inconnue « %s »', n, v_conf); end if;
    if v_cat is null then v_errors := v_errors || format('ligne %s : catégorie inconnue « %s »', n, coalesce(r ->> 'categorie', '')); end if;
    if v_zone is null then v_errors := v_errors || format('ligne %s : zone inconnue « %s »', n, coalesce(r ->> 'zone', '')); end if;
    if v_type is null then v_errors := v_errors || format('ligne %s : type de dommage inconnu « %s »', n, coalesce(r ->> 'type', '')); end if;
    if v_sev is null then v_errors := v_errors || format('ligne %s : gravité inconnue « %s »', n, coalesce(r ->> 'gravite', '')); end if;
    if v_rep is null then v_errors := v_errors || format('ligne %s : type de réparation inconnu « %s »', n, coalesce(r ->> 'reparation', '')); end if;
    begin v_low := (r ->> 'prix_bas')::numeric; v_med := (r ->> 'prix_median')::numeric; v_high := (r ->> 'prix_haut')::numeric;
    exception when others then v_low := null; v_med := null; v_high := null; end;
    if v_low is null or v_med is null or v_high is null or v_low <= 0 or v_med <= 0 or v_high <= 0 then v_errors := v_errors || format('ligne %s : les trois prix doivent être des nombres positifs', n);
    elsif not (v_low <= v_med and v_med <= v_high) then v_errors := v_errors || format('ligne %s : il faut prix_bas ≤ prix_median ≤ prix_haut (%s ≤ %s ≤ %s)', n, v_low, v_med, v_high); end if;
    begin v_count := (r ->> 'nb_devis')::int; exception when others then v_count := null; end;
    if v_count is null or v_count <= 0 then v_errors := v_errors || format('ligne %s : nb_devis doit être un entier positif', n); end if;
    begin v_date := (r ->> 'date')::date; exception when others then v_date := null; end;
    if v_date is null then v_errors := v_errors || format('ligne %s : date invalide (attendu AAAA-MM-JJ)', n);
    elsif v_date > current_date then v_errors := v_errors || format('ligne %s : la date ne peut pas être dans le futur', n); end if;
    if array_length(v_errors, 1) is null then
      v_rows := v_rows || jsonb_build_object('city', v_city, 'cat', v_cat, 'zone', v_zone, 'type', v_type, 'sev', v_sev, 'rep', v_rep, 'low', v_low, 'med', v_med, 'high', v_high, 'count', v_count, 'date', v_date, 'src', v_src, 'conf', v_conf);
    end if;
  end loop;
  if n = 0 then raise exception 'import_refused: fichier vide'; end if;
  -- Deux lignes identiques dans le même fichier : refusé aussi (on ne sait pas laquelle garder).
  if array_length(v_errors, 1) is null then
    if exists (select 1 from jsonb_array_elements(v_rows) e group by public.ref_key(e ->> 'city'), e ->> 'cat', e ->> 'zone', e ->> 'type', e ->> 'sev', e ->> 'rep' having count(*) > 1) then
      v_errors := v_errors || 'le fichier contient deux lignes pour le même cas (même ville, catégorie, zone, type, gravité et réparation)';
    end if;
  end if;
  if array_length(v_errors, 1) is not null then
    raise exception 'import_refused: %', array_to_string(v_errors, E'\n');
  end if;
  for r in select * from jsonb_array_elements(v_rows) loop
    insert into public.reference_price_grid (city, city_key, car_category, zone_group, damage_type, severity, repair_type, price_low, price_median, price_high, source, confidence, sample_count, collected_on)
    values (r ->> 'city', public.ref_key(r ->> 'city'), (r ->> 'cat')::public.vehicle_category, r ->> 'zone', r ->> 'type', r ->> 'sev', r ->> 'rep',
            (r ->> 'low')::numeric, (r ->> 'med')::numeric, (r ->> 'high')::numeric, r ->> 'src', r ->> 'conf', (r ->> 'count')::int, (r ->> 'date')::date)
    on conflict (coalesce(city_key, ''), car_category, zone_group, damage_type, severity, repair_type) do update
      set city = excluded.city, price_low = excluded.price_low, price_median = excluded.price_median, price_high = excluded.price_high, source = excluded.source, confidence = excluded.confidence,
          sample_count = excluded.sample_count, collected_on = excluded.collected_on, imported_at = now();
  end loop;
  return jsonb_build_object('imported', n);
end;
$function$;
revoke all on function public.import_reference_prices(jsonb, text) from public, anon, authenticated;
grant execute on function public.import_reference_prices(jsonb, text) to service_role;

drop function if exists public.reference_tariff_for_agency(uuid);
CREATE OR REPLACE FUNCTION public.reference_tariff_for_agency(p_agency_id uuid)
 RETURNS TABLE(zone_group text, family text, severity text, price_low numeric, price_median numeric, price_high numeric, source text, sample_count integer, collected_on date, repair_type text, scope text, stale boolean, category_used text, confidence text)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
#variable_conflict use_column
declare
  v_key text;
begin
  if not public.is_agency_manager(p_agency_id) then raise exception 'not_allowed'; end if;
  perform public.seed_category_coefficients(p_agency_id);
  select public.ref_key(ville) into v_key from public.agencies where id = p_agency_id;
  return query
  with cells as (
    select c.zone_group, c.family, s.severity from public.tariff_cells() c cross join (values ('leger'), ('modere'), ('grave')) s(severity)
  ), cand as (
    select c.zone_group, c.family, c.severity, r.price_low, r.price_median, r.price_high, r.source, r.sample_count, r.collected_on, r.repair_type, r.city_key, r.car_category, r.confidence, co.coefficient,
           row_number() over (partition by c.zone_group, c.family, c.severity
                              order by (r.city_key is not null) desc, (r.car_category = 'economique') desc, r.sample_count desc, r.collected_on desc) as rn
      from cells c
      join public.reference_price_grid r on r.zone_group = c.zone_group and r.severity = c.severity
       and (r.city_key is null or r.city_key = v_key) and public.damage_family(r.zone_group, r.damage_type) = c.family
      join public.agency_category_coefficients co on co.agency_id = p_agency_id and co.car_category = r.car_category
  )
  select k.zone_group, k.family, k.severity,
         round(k.price_low / k.coefficient, 2), round(k.price_median / k.coefficient, 2), round(k.price_high / k.coefficient, 2),
         k.source, k.sample_count, k.collected_on, k.repair_type,
         case when k.city_key is null then 'national' else 'ville' end, k.collected_on < (current_date - interval '12 months')::date, k.car_category::text, k.confidence
    from cand k where k.rn = 1;
end;
$function$;
revoke all on function public.reference_tariff_for_agency(uuid) from public, anon;
grant execute on function public.reference_tariff_for_agency(uuid) to authenticated;

CREATE OR REPLACE FUNCTION public.reference_tariff_for_agency_system(p_agency_id uuid)
 RETURNS TABLE(zone_group text, family text, severity text, price_median numeric)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
#variable_conflict use_column
declare
  v_key text;
begin
  perform public.seed_category_coefficients(p_agency_id);
  select public.ref_key(ville) into v_key from public.agencies where id = p_agency_id;
  return query
  with cells as (
    select c.zone_group, c.family, s.severity from public.tariff_cells() c cross join (values ('leger'), ('modere'), ('grave')) s(severity)
  ), cand as (
    select c.zone_group, c.family, c.severity, r.price_median as med, co.coefficient,
           row_number() over (partition by c.zone_group, c.family, c.severity
                              order by (r.city_key is not null) desc, (r.car_category = 'economique') desc, r.sample_count desc, r.collected_on desc) as rn
      from cells c
      join public.reference_price_grid r on r.zone_group = c.zone_group and r.severity = c.severity and r.confidence <> 'basse'
       and (r.city_key is null or r.city_key = v_key) and public.damage_family(r.zone_group, r.damage_type) = c.family
      join public.agency_category_coefficients co on co.agency_id = p_agency_id and co.car_category = r.car_category
  )
  select k.zone_group, k.family, k.severity, round(k.med / k.coefficient, 2) from cand k where k.rn = 1;
end;
$function$;
revoke all on function public.reference_tariff_for_agency_system(uuid) from public, anon, authenticated;
