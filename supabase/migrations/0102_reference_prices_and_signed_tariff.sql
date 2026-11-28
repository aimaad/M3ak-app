-- M3ak — « le prix des dommages », partie A : barème de référence BIBIP, barème par zone, coefficient par catégorie, barème signé au départ.
--
--  * Barème de l'agence par GROUPE DE ZONES (portière ou aile, pare-chocs, capot ou coffre, jante, rétroviseur, pare-brise, siège) : les 18 prix
--    actuels sont reportés dans les cases correspondantes, sans perte (l'ancienne table `damage_price_grid` reste en place, intacte, mais n'est plus lue).
--  * Coefficient par catégorie de voiture (réglable par le propriétaire). Prix retenu = barème × coefficient, arrondi à 50 MAD ; la ligne montre le calcul.
--  * Barème « figé » au départ : copie du barème en vigueur, scellée avec le contrat ; le retour utilise CE barème, même modifié depuis.
--  * `reference_price_grid` : prix de référence BIBIP (devis de garages), écrits UNIQUEMENT par la clé de service (import_reference_prices) ;
--    aucune agence ne lit la table : elle ne reçoit que sa ligne de référence, via une fonction réservée au propriétaire et au responsable.
--  * L'IA ne fixe jamais un prix : un montant vient d'un barème, d'une référence ou (partie B) d'une facture.

-- ------------------------------------------------------------------ 0. correctif de sécurité : « responsable » ne renvoie plus jamais NULL
-- Pour quelqu'un qui n'est PAS membre de l'agence, is_agency_manager renvoyait NULL (et non false). Dans une fonction, `if not is_agency_manager(...) then raise`
-- ne levait alors AUCUNE erreur : un utilisateur d'une autre agence pouvait appeler une fonction de réglage ou de calcul pour une agence qui n'est pas la sienne.
-- (Les règles d'accès aux tables, elles, traitaient NULL comme « refusé » et n'étaient pas concernées.) Désormais : vrai ou faux, jamais NULL.
create or replace function public.is_agency_manager(target_agency_id uuid)
returns boolean
language sql
security definer
set search_path = public
stable
as $$
  select coalesce(public.agency_role_of(target_agency_id) in ('owner', 'manager'), false);
$$;

-- ------------------------------------------------------------------ 1. petites fonctions de vocabulaire
create or replace function public.round50(p numeric) returns numeric language sql immutable as $$ select round(p / 50.0) * 50 $$;

-- Groupe de zones d'un dommage (7 groupes de la mission ; les zones sans groupe propre rejoignent le plus proche).
create or replace function public.damage_zone_group(p_zone text, p_type text default null)
returns text
language sql
immutable
as $$
  select case
    when p_zone like 'jante\_%' or p_type = 'jante_frottee' then 'jante'
    when p_zone like 'retroviseur\_%' then 'retroviseur'
    when p_zone in ('pare_brise', 'lunette_arriere', 'vitre') then 'pare_brise'
    when p_zone in ('tableau_de_bord', 'siege_avant', 'siege_arriere', 'coffre_interieur', 'interieur') then 'siege'
    when p_zone like 'pare\_choc\_%' or p_zone in ('calandre', 'phare_avant', 'feu_arriere') then 'pare_chocs'
    when p_zone in ('capot', 'coffre', 'toit') then 'capot'
    else 'portiere'   -- portières, ailes, bas de caisse, « autre »
  end;
$$;

-- Famille de prix : la carrosserie distingue rayure et bosse ; les autres groupes ont un seul prix par gravité.
create or replace function public.damage_family(p_group text, p_type text)
returns text
language sql
immutable
as $$
  select case p_group
    when 'jante' then 'jante' when 'retroviseur' then 'retroviseur' when 'pare_brise' then 'pare_brise' when 'siege' then 'interieur'
    else case when p_type = 'bosse' then 'bosse' else 'rayure' end
  end;
$$;

create or replace function public.tariff_cells()
returns table (zone_group text, family text)
language sql
immutable
as $$
  select * from (values ('portiere', 'rayure'), ('portiere', 'bosse'), ('pare_chocs', 'rayure'), ('pare_chocs', 'bosse'), ('capot', 'rayure'), ('capot', 'bosse'),
                        ('jante', 'jante'), ('retroviseur', 'retroviseur'), ('pare_brise', 'pare_brise'), ('siege', 'interieur')) as v(zone_group, family);
$$;

-- Prix de départ par famille (les 18 valeurs d'origine).
create or replace function public.default_family_prices()
returns table (family text, severity text, amount numeric)
language sql
immutable
as $$
  select * from (values
    ('rayure', 'leger', 300), ('rayure', 'modere', 500), ('rayure', 'grave', 800),
    ('bosse', 'leger', 500), ('bosse', 'modere', 900), ('bosse', 'grave', 1500),
    ('jante', 'leger', 300), ('jante', 'modere', 500), ('jante', 'grave', 900),
    ('pare_brise', 'leger', 400), ('pare_brise', 'modere', 1000), ('pare_brise', 'grave', 2000),
    ('retroviseur', 'leger', 300), ('retroviseur', 'modere', 600), ('retroviseur', 'grave', 1200),
    ('interieur', 'leger', 200), ('interieur', 'modere', 400), ('interieur', 'grave', 800)
  ) as v(family, severity, amount);
$$;

create or replace function public.ref_key(p text)
returns text
language sql
immutable
as $$ select nullif(regexp_replace(lower(translate(btrim(coalesce(p, '')), 'àâäÀÂÄéèêëÉÈÊËîïÎÏôöÔÖùûüÙÛÜçÇ', 'aaaaaaeeeeeeeeiiiioooouuuuuucc')), '[^a-z0-9]+', '', 'g'), '') $$;

-- ------------------------------------------------------------------ 2. coefficient par catégorie de voiture
create table if not exists public.agency_category_coefficients (
  agency_id uuid not null references public.agencies (id) on delete cascade,
  car_category public.vehicle_category not null,
  coefficient numeric(4, 2) not null check (coefficient between 0.5 and 5),
  primary key (agency_id, car_category)
);
alter table public.agency_category_coefficients enable row level security;
drop policy if exists "agency_category_coefficients_manager_all" on public.agency_category_coefficients;
create policy "agency_category_coefficients_manager_all" on public.agency_category_coefficients for all using (public.is_agency_manager(agency_id)) with check (public.is_agency_manager(agency_id));

create or replace function public.default_category_coefficients()
returns table (car_category public.vehicle_category, coefficient numeric)
language sql
immutable
as $$
  select * from (values ('economique'::public.vehicle_category, 1.0), ('compacte', 1.0), ('berline', 1.2), ('suv', 1.3), ('utilitaire', 1.2), ('minibus', 1.3), ('luxe', 2.0)) as v(car_category, coefficient);
$$;

-- ------------------------------------------------------------------ 3. barème de l'agence par groupe de zones (+ historique pour y revenir)
create table if not exists public.damage_tariff (
  agency_id uuid not null references public.agencies (id) on delete cascade,
  zone_group text not null check (zone_group in ('portiere', 'pare_chocs', 'capot', 'jante', 'retroviseur', 'pare_brise', 'siege')),
  family text not null check (family in ('rayure', 'bosse', 'jante', 'pare_brise', 'retroviseur', 'interieur')),
  severity text not null check (severity in ('leger', 'modere', 'grave')),
  amount numeric(10, 2) not null check (amount >= 0),
  updated_at timestamptz not null default now(),
  primary key (agency_id, zone_group, family, severity)
);
create table if not exists public.damage_tariff_history (
  id uuid primary key default gen_random_uuid(),
  agency_id uuid not null references public.agencies (id) on delete cascade,
  saved_at timestamptz not null default now(),
  saved_by uuid references auth.users (id),
  reason text not null,
  rows jsonb not null,
  restored_at timestamptz
);
create index if not exists damage_tariff_history_agency_idx on public.damage_tariff_history (agency_id, saved_at desc);
alter table public.damage_tariff enable row level security;
alter table public.damage_tariff_history enable row level security;
drop policy if exists "damage_tariff_manager_all" on public.damage_tariff;
create policy "damage_tariff_manager_all" on public.damage_tariff for all using (public.is_agency_manager(agency_id)) with check (public.is_agency_manager(agency_id));
drop policy if exists "damage_tariff_history_manager_select" on public.damage_tariff_history;
create policy "damage_tariff_history_manager_select" on public.damage_tariff_history for select using (public.is_agency_manager(agency_id));

-- Report SANS PERTE des 18 prix actuels (y compris ceux que le propriétaire a modifiés) dans les cases correspondantes.
insert into public.damage_tariff (agency_id, zone_group, family, severity, amount)
select g.agency_id, c.zone_group, c.family, g.severity, g.amount
  from public.damage_price_grid g join public.tariff_cells() c on c.family = g.category
on conflict do nothing;

-- Une modification du barème est tracée (qui, quoi, ancien et nouveau prix) ; les applications en bloc écrivent un seul événement.
create or replace function public.audit_damage_tariff()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if coalesce(current_setting('m3ak.bulk', true), '') = '1' then return NEW; end if;
  if auth.uid() is not null and NEW.amount is distinct from OLD.amount then
    perform public.audit_event(NEW.agency_id, 'damage_tariff_changed', NEW.zone_group || ':' || NEW.family || ':' || NEW.severity, jsonb_build_object('from', OLD.amount, 'to', NEW.amount));
  end if;
  NEW.updated_at := now();
  return NEW;
end;
$$;
drop trigger if exists trg_audit_damage_tariff on public.damage_tariff;
create trigger trg_audit_damage_tariff before update on public.damage_tariff for each row execute function public.audit_damage_tariff();

create or replace function public.seed_category_coefficients(p_agency_id uuid)
returns void
language sql
security definer
set search_path = public
as $$
  insert into public.agency_category_coefficients (agency_id, car_category, coefficient)
  select p_agency_id, car_category, coefficient from public.default_category_coefficients() on conflict do nothing;
$$;
revoke all on function public.seed_category_coefficients(uuid) from public, anon, authenticated;

-- ------------------------------------------------------------------ 4. barème de référence BIBIP (jamais lisible par une agence)
create table if not exists public.reference_price_grid (
  id uuid primary key default gen_random_uuid(),
  city text,
  city_key text,                 -- null = prix national
  car_category public.vehicle_category not null,
  zone_group text not null check (zone_group in ('portiere', 'pare_chocs', 'capot', 'jante', 'retroviseur', 'pare_brise', 'siege')),
  damage_type text not null check (damage_type in ('rayure', 'bosse', 'eclat', 'fissure', 'jante_frottee', 'tache', 'brulure', 'piece_manquante')),
  severity text not null check (severity in ('leger', 'modere', 'grave')),
  repair_type text not null check (repair_type in ('polish', 'debosselage', 'debosselage_peinture', 'peinture_element', 'peinture_pare_chocs', 'remplacement_piece', 'remplacement_coque',
                                                  'remplacement_retroviseur', 'renovation_jante', 'reparation_impact', 'nettoyage', 'reparation_siege')),
  price_low numeric(10, 2) not null check (price_low > 0),
  price_median numeric(10, 2) not null check (price_median > 0),
  price_high numeric(10, 2) not null check (price_high > 0),
  source text not null default 'devis_garages' check (source in ('devis_garages', 'reparations_reelles')),
  sample_count int not null check (sample_count > 0),
  collected_on date not null,
  imported_at timestamptz not null default now(),
  check (price_low <= price_median and price_median <= price_high)
);
create unique index if not exists reference_price_grid_key on public.reference_price_grid (coalesce(city_key, ''), car_category, zone_group, damage_type, severity, repair_type);
alter table public.reference_price_grid enable row level security;
revoke all on public.reference_price_grid from public, anon, authenticated;     -- aucune politique : seule la clé de service écrit, aucune agence ne lit

-- Import (clé de service seulement). `p_rows` = lignes du fichier CSV (clés : ville, categorie, zone, type, gravite, reparation, prix_bas, prix_median,
-- prix_haut, nb_devis, date). Tout est validé : à la moindre ligne fautive, RIEN n'est importé et l'erreur liste les lignes (« ligne 3 : … »).
create or replace function public.import_reference_prices(p_rows jsonb, p_source text default 'devis_garages')
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  r jsonb;
  n int := 0;
  v_errors text[] := '{}';
  v_cat text; v_zone text; v_type text; v_sev text; v_rep text; v_city text;
  v_low numeric; v_med numeric; v_high numeric; v_count int; v_date date;
  v_rows jsonb := '[]'::jsonb;
begin
  if p_source not in ('devis_garages', 'reparations_reelles') then raise exception 'import_refused: source inconnue'; end if;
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
      v_rows := v_rows || jsonb_build_object('city', v_city, 'cat', v_cat, 'zone', v_zone, 'type', v_type, 'sev', v_sev, 'rep', v_rep, 'low', v_low, 'med', v_med, 'high', v_high, 'count', v_count, 'date', v_date);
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
    insert into public.reference_price_grid (city, city_key, car_category, zone_group, damage_type, severity, repair_type, price_low, price_median, price_high, source, sample_count, collected_on)
    values (r ->> 'city', public.ref_key(r ->> 'city'), (r ->> 'cat')::public.vehicle_category, r ->> 'zone', r ->> 'type', r ->> 'sev', r ->> 'rep',
            (r ->> 'low')::numeric, (r ->> 'med')::numeric, (r ->> 'high')::numeric, p_source, (r ->> 'count')::int, (r ->> 'date')::date)
    on conflict (coalesce(city_key, ''), car_category, zone_group, damage_type, severity, repair_type) do update
      set city = excluded.city, price_low = excluded.price_low, price_median = excluded.price_median, price_high = excluded.price_high, source = excluded.source,
          sample_count = excluded.sample_count, collected_on = excluded.collected_on, imported_at = now();
  end loop;
  return jsonb_build_object('imported', n);
end;
$$;
revoke all on function public.import_reference_prices(jsonb, text) from public, anon, authenticated;
grant execute on function public.import_reference_prices(jsonb, text) to service_role;

-- La référence d'une agence : pour chaque case de son barème, la ligne de sa ville (sinon nationale), ramenée au « prix de base » (catégorie × coefficient 1).
-- Propriétaire et responsable seulement ; jamais une ligne brute de la table.
create or replace function public.reference_tariff_for_agency(p_agency_id uuid)
returns table (zone_group text, family text, severity text, price_low numeric, price_median numeric, price_high numeric, source text, sample_count int,
               collected_on date, repair_type text, scope text, stale boolean, category_used text)
language plpgsql
stable
security definer
set search_path = public
as $$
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
    select c.zone_group, c.family, c.severity, r.price_low, r.price_median, r.price_high, r.source, r.sample_count, r.collected_on, r.repair_type, r.city_key, r.car_category, co.coefficient,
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
         case when k.city_key is null then 'national' else 'ville' end, k.collected_on < (current_date - interval '12 months')::date, k.car_category::text
    from cand k where k.rn = 1;
end;
$$;
revoke all on function public.reference_tariff_for_agency(uuid) from public, anon;
grant execute on function public.reference_tariff_for_agency(uuid) to authenticated;

-- Les nouvelles agences démarrent avec la référence de leur ville quand elle existe (sinon les valeurs par défaut, case par case).
create or replace function public.seed_damage_tariff(p_agency_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_new boolean := not exists (select 1 from public.damage_tariff where agency_id = p_agency_id);
begin
  insert into public.damage_tariff (agency_id, zone_group, family, severity, amount)
  select p_agency_id, c.zone_group, c.family, d.severity, d.amount from public.tariff_cells() c join public.default_family_prices() d on d.family = c.family
  on conflict do nothing;
  if v_new then
    perform set_config('m3ak.bulk', '1', true);
    update public.damage_tariff t set amount = public.round50(ref.price_median)
      from (select * from public.reference_tariff_for_agency_system(p_agency_id)) ref
     where t.agency_id = p_agency_id and t.zone_group = ref.zone_group and t.family = ref.family and t.severity = ref.severity;
    perform set_config('m3ak.bulk', '', true);
  end if;
end;
$$;
revoke all on function public.seed_damage_tariff(uuid) from public, anon, authenticated;

-- Même calcul que reference_tariff_for_agency, sans contrôle d'utilisateur (démarrage d'une nouvelle agence).
create or replace function public.reference_tariff_for_agency_system(p_agency_id uuid)
returns table (zone_group text, family text, severity text, price_median numeric)
language plpgsql
stable
security definer
set search_path = public
as $$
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
      join public.reference_price_grid r on r.zone_group = c.zone_group and r.severity = c.severity
       and (r.city_key is null or r.city_key = v_key) and public.damage_family(r.zone_group, r.damage_type) = c.family
      join public.agency_category_coefficients co on co.agency_id = p_agency_id and co.car_category = r.car_category
  )
  select k.zone_group, k.family, k.severity, round(k.med / k.coefficient, 2) from cand k where k.rn = 1;
end;
$$;
revoke all on function public.reference_tariff_for_agency_system(uuid) from public, anon, authenticated;

create or replace function public.ensure_inspection_pricing(p_agency_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_agency_manager(p_agency_id) then raise exception 'not_allowed'; end if;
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
revoke all on function public.ensure_inspection_pricing(uuid) from public, anon;
grant execute on function public.ensure_inspection_pricing(uuid) to authenticated;

-- « Partir du barème de référence BIBIP » : propriétaire seulement. Le barème actuel est gardé (historique) pour pouvoir y revenir.
create or replace function public.save_tariff_history(p_agency_id uuid, p_reason text)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id uuid;
begin
  insert into public.damage_tariff_history (agency_id, saved_by, reason, rows)
  select p_agency_id, auth.uid(), p_reason, coalesce(jsonb_agg(jsonb_build_object('zone_group', zone_group, 'family', family, 'severity', severity, 'amount', amount)), '[]'::jsonb)
    from public.damage_tariff where agency_id = p_agency_id
  returning id into v_id;
  return v_id;
end;
$$;
revoke all on function public.save_tariff_history(uuid, text) from public, anon, authenticated;

create or replace function public.apply_reference_tariff(p_agency_id uuid)
returns int
language plpgsql
security definer
set search_path = public
as $$
declare
  v_n int;
begin
  if public.agency_role_of(p_agency_id) is distinct from 'owner' then raise exception 'not_allowed'; end if;
  perform public.ensure_inspection_pricing(p_agency_id);
  if not exists (select 1 from public.reference_tariff_for_agency_system(p_agency_id)) then raise exception 'reference_unavailable'; end if;
  perform public.save_tariff_history(p_agency_id, 'avant_reference');
  perform set_config('m3ak.bulk', '1', true);
  update public.damage_tariff t set amount = public.round50(ref.price_median), updated_at = now()
    from public.reference_tariff_for_agency_system(p_agency_id) ref
   where t.agency_id = p_agency_id and t.zone_group = ref.zone_group and t.family = ref.family and t.severity = ref.severity;
  get diagnostics v_n = row_count;
  perform set_config('m3ak.bulk', '', true);
  perform public.audit_event(p_agency_id, 'damage_tariff_from_reference', 'barème', jsonb_build_object('cells', v_n));
  return v_n;
end;
$$;
revoke all on function public.apply_reference_tariff(uuid) from public, anon;
grant execute on function public.apply_reference_tariff(uuid) to authenticated;

-- Retour au barème précédent (le barème actuel est lui aussi gardé : on peut revenir en arrière puis en avant).
create or replace function public.restore_previous_tariff(p_agency_id uuid)
returns int
language plpgsql
security definer
set search_path = public
as $$
declare
  v_h public.damage_tariff_history%rowtype;
  v_n int;
begin
  if public.agency_role_of(p_agency_id) is distinct from 'owner' then raise exception 'not_allowed'; end if;
  select * into v_h from public.damage_tariff_history where agency_id = p_agency_id and restored_at is null order by saved_at desc limit 1;
  if not found then raise exception 'no_previous_tariff'; end if;
  perform public.save_tariff_history(p_agency_id, 'avant_retour');
  perform set_config('m3ak.bulk', '1', true);
  update public.damage_tariff t set amount = (e ->> 'amount')::numeric, updated_at = now()
    from jsonb_array_elements(v_h.rows) e
   where t.agency_id = p_agency_id and t.zone_group = e ->> 'zone_group' and t.family = e ->> 'family' and t.severity = e ->> 'severity';
  get diagnostics v_n = row_count;
  perform set_config('m3ak.bulk', '', true);
  update public.damage_tariff_history set restored_at = now() where id = v_h.id;
  perform public.audit_event(p_agency_id, 'damage_tariff_restored', 'barème', jsonb_build_object('cells', v_n, 'from', v_h.saved_at));
  return v_n;
end;
$$;
revoke all on function public.restore_previous_tariff(uuid) from public, anon;
grant execute on function public.restore_previous_tariff(uuid) to authenticated;

-- Valeurs par défaut du barème (ancienne fonction de 0098, désormais sur le nouveau barème ; l'historique garde l'ancien).
create or replace function public.reset_damage_prices(p_agency_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_agency_manager(p_agency_id) then raise exception 'not_allowed'; end if;
  perform public.ensure_inspection_pricing(p_agency_id);
  perform public.save_tariff_history(p_agency_id, 'avant_valeurs_par_defaut');
  perform set_config('m3ak.bulk', '1', true);
  update public.damage_tariff t set amount = d.amount, updated_at = now()
    from public.default_family_prices() d where t.agency_id = p_agency_id and t.family = d.family and t.severity = d.severity;
  perform set_config('m3ak.bulk', '', true);
  perform public.audit_event(p_agency_id, 'damage_tariff_reset', 'barème', null);
end;
$$;
revoke all on function public.reset_damage_prices(uuid) from public, anon;
grant execute on function public.reset_damage_prices(uuid) to authenticated;

-- ------------------------------------------------------------------ 5. barème FIGÉ au départ (scellé avec le contrat)
create table if not exists public.departure_tariffs (
  rental_id uuid primary key references public.rentals (id) on delete cascade,
  agency_id uuid not null references public.agencies (id) on delete cascade,
  vehicle_category text,
  coefficient numeric(4, 2) not null default 1,
  rows jsonb not null,                       -- [{zone_group, family, severity, amount}] : le barème de BASE (avant coefficient)
  sha256 text not null,
  taken_at timestamptz not null default now(),
  locked_at timestamptz
);
alter table public.departure_tariffs enable row level security;
drop policy if exists "departure_tariffs_manager_select" on public.departure_tariffs;
create policy "departure_tariffs_manager_select" on public.departure_tariffs for select using (public.is_agency_manager(agency_id));

create or replace function public.departure_tariffs_lock_guard()
returns trigger
language plpgsql
as $$
begin
  if TG_OP = 'DELETE' then
    if OLD.locked_at is not null then raise exception 'tariff_snapshot_locked'; end if;
    return OLD;
  end if;
  if OLD.locked_at is not null and (NEW.rows is distinct from OLD.rows or NEW.coefficient is distinct from OLD.coefficient or NEW.sha256 is distinct from OLD.sha256) then
    raise exception 'tariff_snapshot_locked';
  end if;
  return NEW;
end;
$$;
drop trigger if exists trg_departure_tariffs_lock on public.departure_tariffs;
create trigger trg_departure_tariffs_lock before update or delete on public.departure_tariffs for each row execute function public.departure_tariffs_lock_guard();

-- Le barème en vigueur pour CETTE location, figé tant que le contrat n'est pas signé et scellé ; ensuite il ne change plus.
-- Renvoie aussi le prix final par case (barème × coefficient de la catégorie du véhicule, arrondi à 50) pour l'annexe du contrat.
create or replace function public.get_departure_tariff(p_rental_id uuid)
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
  if not found or not public.is_agency_member(v_rental.agency_id) then raise exception 'forbidden'; end if;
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
revoke all on function public.get_departure_tariff(uuid) from public, anon;
grant execute on function public.get_departure_tariff(uuid) to authenticated;

-- Le barème est scellé avec le contrat : au scellement du PDF, ou au départ de la voiture (le premier des deux).
create or replace function public.lock_departure_tariff_on_seal()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  update public.departure_tariffs set locked_at = now() where rental_id = NEW.rental_id and locked_at is null;
  return NEW;
end;
$$;
drop trigger if exists trg_lock_departure_tariff_seal on public.contracts;
create trigger trg_lock_departure_tariff_seal after update of pdf_sha256 on public.contracts
  for each row when (NEW.pdf_sha256 is not null and OLD.pdf_sha256 is null) execute function public.lock_departure_tariff_on_seal();

create or replace function public.lock_departure_tariff_on_start()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  update public.departure_tariffs set locked_at = now() where rental_id = NEW.id and locked_at is null;
  return NEW;
end;
$$;
drop trigger if exists trg_lock_departure_tariff_start on public.rentals;
create trigger trg_lock_departure_tariff_start after update of statut on public.rentals
  for each row when (NEW.statut::text = 'en_cours' and OLD.statut::text is distinct from 'en_cours') execute function public.lock_departure_tariff_on_start();

-- Montant d'un dommage pour une location : barème FIGÉ au départ (s'il existe), sinon barème actuel de l'agence ; × coefficient de la catégorie, arrondi à 50.
create or replace function public.damage_amount_for(p_rental_id uuid, p_zone text, p_type text, p_gravite text)
returns table (zone_group text, family text, base numeric, coef numeric, amount numeric, source text)
language plpgsql
stable
security definer
set search_path = public
as $$
#variable_conflict use_column
declare
  v_rental public.rentals%rowtype;
  v_snap public.departure_tariffs%rowtype;
  v_group text := public.damage_zone_group(p_zone, p_type);
  v_family text;
  v_base numeric;
  v_coef numeric;
  v_source text := 'agency';
begin
  v_family := public.damage_family(v_group, p_type);
  select * into v_rental from public.rentals where id = p_rental_id;
  select * into v_snap from public.departure_tariffs where rental_id = p_rental_id;
  if found then
    select (e ->> 'amount')::numeric into v_base from jsonb_array_elements(v_snap.rows) e
     where e ->> 'zone_group' = v_group and e ->> 'family' = v_family and e ->> 'severity' = p_gravite;
    if v_base is not null then v_coef := v_snap.coefficient; v_source := case when v_snap.locked_at is not null then 'signed' else 'agency' end; end if;
  end if;
  if v_base is null then
    select t.amount into v_base from public.damage_tariff t where t.agency_id = v_rental.agency_id and t.zone_group = v_group and t.family = v_family and t.severity = p_gravite;
    select coalesce((select c.coefficient from public.agency_category_coefficients c join public.vehicles v on v.categorie = c.car_category where c.agency_id = v_rental.agency_id and v.id = v_rental.vehicle_id), 1) into v_coef;
    v_source := 'agency';
  end if;
  v_base := coalesce(v_base, 0);
  v_coef := coalesce(v_coef, 1);
  return query select v_group, v_family, v_base, v_coef, public.round50(v_base * v_coef), v_source;
end;
$$;
revoke all on function public.damage_amount_for(uuid, text, text, text) from public, anon, authenticated;

-- ------------------------------------------------------------------ 6. la retenue lit le barème figé (ou, à défaut, le barème actuel) × coefficient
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
