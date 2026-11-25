-- M3ak — barème de l'agence et retenues sur la caution (tables ; le calcul et les écrans arrivent avec le retour du client).
--
-- Tout ce qui est chiffré (barème, prix, retenue) est réservé au propriétaire et au responsable : un employé ne lit AUCUNE de ces tables.
--   * damage_price_grid : prix d'un dommage selon sa catégorie et sa gravité ;
--   * equipment_prices : prix d'un équipement manquant ;
--   * agency_inspection_settings : prix du litre, tolérance de retard, réservoir par défaut, nettoyage, odeur de tabac ;
--   * deposit_settlements (+ lignes) : la retenue de chaque location, avec la base de calcul de chaque ligne.
-- `ensure_inspection_pricing(agence)` crée les valeurs de départ (rejouable, ne remplace jamais une valeur déjà modifiée).

create table if not exists public.damage_price_grid (
  agency_id uuid not null references public.agencies (id) on delete cascade,
  category text not null check (category in ('rayure', 'bosse', 'jante', 'pare_brise', 'retroviseur', 'interieur')),
  severity text not null check (severity in ('leger', 'modere', 'grave')),
  amount numeric(10, 2) not null check (amount >= 0),
  primary key (agency_id, category, severity)
);

create table if not exists public.equipment_prices (
  agency_id uuid not null references public.agencies (id) on delete cascade,
  equipment text not null check (equipment in ('roue_secours', 'cric', 'triangle', 'gilet', 'papiers', 'double_cles', 'siege_bebe')),
  amount numeric(10, 2) not null check (amount >= 0),
  primary key (agency_id, equipment)
);

create table if not exists public.agency_inspection_settings (
  agency_id uuid primary key references public.agencies (id) on delete cascade,
  fuel_price_per_litre numeric(6, 2) not null default 15 check (fuel_price_per_litre >= 0),
  late_tolerance_minutes int not null default 60 check (late_tolerance_minutes between 0 and 1440),
  default_tank_litres int not null default 50 check (default_tank_litres between 10 and 200),
  cleaning_dirty numeric(10, 2) not null default 100 check (cleaning_dirty >= 0),
  cleaning_very_dirty numeric(10, 2) not null default 300 check (cleaning_very_dirty >= 0),
  tobacco_odor numeric(10, 2) not null default 300 check (tobacco_odor >= 0),
  updated_by uuid references auth.users (id),
  updated_at timestamptz not null default now()
);

create table if not exists public.deposit_settlements (
  id uuid primary key default gen_random_uuid(),
  agency_id uuid not null references public.agencies (id) on delete cascade,
  rental_id uuid not null unique references public.rentals (id) on delete cascade,
  deposit_id uuid references public.deposits (id) on delete set null,
  total_retained numeric(10, 2) not null default 0 check (total_retained >= 0),
  total_returned numeric(10, 2) not null default 0 check (total_returned >= 0),
  amount_due numeric(10, 2) not null default 0 check (amount_due >= 0),
  validated_by uuid references auth.users (id),
  validated_at timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists public.deposit_settlement_lines (
  id uuid primary key default gen_random_uuid(),
  settlement_id uuid not null references public.deposit_settlements (id) on delete cascade,
  agency_id uuid not null references public.agencies (id) on delete cascade,
  kind text not null check (kind in ('dommage', 'carburant', 'kilometres', 'retard', 'equipement', 'nettoyage', 'tabac')),
  label text not null,
  basis text,
  finding_id uuid references public.inspection_findings (id) on delete set null,
  amount numeric(10, 2) not null default 0 check (amount >= 0),
  -- Un ajustement du propriétaire garde l'ancien montant et sa raison (jamais de modification silencieuse).
  adjusted_from numeric(10, 2),
  adjust_reason text,
  adjusted_by uuid references auth.users (id),
  created_at timestamptz not null default now(),
  check (adjusted_from is null or length(btrim(coalesce(adjust_reason, ''))) >= 3)
);

do $$
declare
  t text;
begin
  foreach t in array array['damage_price_grid', 'equipment_prices', 'agency_inspection_settings', 'deposit_settlements', 'deposit_settlement_lines'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists "%s_manager_all" on public.%I', t, t);
    execute format('create policy "%s_manager_all" on public.%I for all using (public.is_agency_manager(agency_id)) with check (public.is_agency_manager(agency_id))', t, t);
  end loop;
end $$;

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
  select p_agency_id, e, a from (values ('triangle', 100), ('gilet', 50), ('cric', 250), ('roue_secours', 600), ('double_cles', 800), ('papiers', 200), ('siege_bebe', 300)) as v(e, a)
  on conflict do nothing;
  insert into public.agency_inspection_settings (agency_id) values (p_agency_id) on conflict do nothing;
end;
$$;
revoke all on function public.ensure_inspection_pricing(uuid) from public, anon;
grant execute on function public.ensure_inspection_pricing(uuid) to authenticated;
