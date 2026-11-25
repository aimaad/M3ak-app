-- M3ak — inspection v2 : le socle (données, preuves infalsifiables, carte des dommages, traçabilité).
--
-- Les anciennes inspections (version 1) gardent leurs tables, leur bucket et leur comportement : RIEN n'y change, en particulier la
-- table `inspection_photos` n'est pas touchée (un téléphone sans la mise à jour continue à travailler normalement).
-- Les nouvelles (version 2) ajoutent :
--   * une table SÉPARÉE `inspection_v2_photos` : plusieurs photos par face (colonne `seq`), empreinte SHA-256, heure DU SERVEUR,
--     qualité mesurée, face reconnue par le serveur (en plus de l'angle visé, gardé pour l'historique) ;
--   * un bucket « inspection-evidence » en AJOUT SEULEMENT (aucune modification, aucune suppression, pour personne) ;
--   * la carte des dommages de chaque voiture (`vehicle_damages`) et les détections de l'IA (`inspection_findings`) ;
--   * un journal qui ne se modifie jamais (`inspection_audit`) ;
--   * une inspection SIGNÉE ne se modifie plus (déclencheurs).
-- Les dommages déjà CONFIRMÉS dans les anciennes inspections amorcent la carte (source « ancienne_inspection »).

alter type public.inspection_type add value if not exists 'reference';

-- ------------------------------------------------------------------ inspections
alter table public.inspections
  add column if not exists version smallint not null default 1 check (version in (1, 2)),
  add column if not exists etat text check (etat is null or etat in ('brouillon', 'analysee', 'signee')),
  add column if not exists started_at timestamptz,
  add column if not exists finished_at timestamptz,
  add column if not exists device_started_at timestamptz,
  add column if not exists device_info jsonb,
  add column if not exists latitude double precision check (latitude is null or latitude between -90 and 90),
  add column if not exists longitude double precision check (longitude is null or longitude between -180 and 180),
  add column if not exists position_accuracy real,
  add column if not exists fuel_eighths smallint check (fuel_eighths is null or fuel_eighths between 0 and 8),
  add column if not exists equipment jsonb,
  add column if not exists cleanliness_interior text check (cleanliness_interior is null or cleanliness_interior in ('propre', 'sale', 'tres_sale')),
  add column if not exists cleanliness_exterior text check (cleanliness_exterior is null or cleanliness_exterior in ('propre', 'sale', 'tres_sale')),
  add column if not exists smoke_odor boolean,
  add column if not exists warning_lights text[],
  add column if not exists manual boolean not null default false,
  add column if not exists quality jsonb not null default '{}'::jsonb,
  add column if not exists plate_read text,
  add column if not exists plate_match boolean,
  add column if not exists model_name text,
  add column if not exists prompt_version text,
  add column if not exists raw_analysis jsonb,
  add column if not exists signature_path text,
  add column if not exists signature_sha256 text,
  add column if not exists signed_at timestamptz;

-- Coordonnées de l'agence (facultatives) : servent à signaler une inspection faite à plus de 2 km (livraison, par exemple).
alter table public.agencies
  add column if not exists latitude double precision check (latitude is null or latitude between -90 and 90),
  add column if not exists longitude double precision check (longitude is null or longitude between -180 and 180);

-- ------------------------------------------------------------------ photos v2 (table séparée de l'ancienne)
-- Les inspections de référence n'ont pas de location : on lève l'obligation, uniquement pour ce type (les anciennes lignes gardent la leur).
alter table public.inspections alter column rental_id drop not null;
alter table public.inspections drop constraint if exists inspections_rental_required;
alter table public.inspections add constraint inspections_rental_required check (rental_id is not null or type::text = 'reference');

create table if not exists public.inspection_v2_photos (
  id uuid primary key default gen_random_uuid(),
  inspection_id uuid not null references public.inspections (id) on delete cascade,
  agency_id uuid not null references public.agencies (id) on delete cascade,
  -- Angle VISÉ par l'application (gardé pour l'historique, jamais modifié).
  angle text not null check (angle in (
    'avant', 'avant_droit', 'lateral_droit', 'arriere_droit', 'arriere', 'arriere_gauche', 'lateral_gauche', 'avant_gauche',
    'jante_avant_droit', 'jante_avant_gauche', 'jante_arriere_droit', 'jante_arriere_gauche',
    'tableau_de_bord', 'siege_avant_gauche', 'banquette_arriere', 'coffre_interieur', 'autre')),
  kind text not null check (kind in ('face', 'interior', 'closeup')),
  seq smallint not null default 1 check (seq between 1 and 20),
  url text not null,
  storage_bucket text not null default 'inspection-evidence' check (storage_bucket = 'inspection-evidence'),
  sha256 text not null check (sha256 ~ '^[0-9a-f]{64}$'),
  server_time timestamptz not null default now(),
  device_time timestamptz,
  width int,
  height int,
  bytes int,
  sharpness real,
  validation text not null default 'non_verifiee' check (validation in ('non_verifiee', 'valide', 'refusee')),
  reject_reason text,
  -- Face RECONNUE par le serveur (peut différer de l'angle visé) : c'est elle qui compte pour le tour et pour l'analyse.
  detected_face text check (detected_face is null or detected_face in ('avant', 'avant_droit', 'droite', 'arriere_droit', 'arriere', 'arriere_gauche', 'gauche', 'avant_gauche')),
  created_at timestamptz not null default now(),
  unique (inspection_id, angle, seq),
  unique (inspection_id, sha256)
);
create index if not exists inspection_v2_photos_inspection_idx on public.inspection_v2_photos (inspection_id);
alter table public.inspection_v2_photos enable row level security;
-- Lecture et ajout pour l'équipe de l'agence ; AUCUNE règle de modification ni de suppression : seul le serveur (rôle service) enregistre la validation.
create policy "inspection_v2_photos_select" on public.inspection_v2_photos for select using (public.is_agency_member(agency_id));
create policy "inspection_v2_photos_insert" on public.inspection_v2_photos for insert with check (public.is_agency_member(agency_id));

-- ------------------------------------------------------------------ carte des dommages d'une voiture
create table if not exists public.vehicle_damages (
  id uuid primary key default gen_random_uuid(),
  agency_id uuid not null references public.agencies (id) on delete cascade,
  vehicle_id uuid not null references public.vehicles (id) on delete cascade,
  zone text not null,
  type text not null,
  gravite text not null default 'leger' check (gravite in ('leger', 'modere', 'grave')),
  statut text not null default 'actif' check (statut in ('actif', 'repare')),
  source text not null default 'inspection' check (source in ('inspection', 'ancienne_inspection', 'manuel')),
  first_seen_inspection_id uuid references public.inspections (id) on delete set null,
  -- Qui en est responsable : une location, l'agence (apparu entre deux locations) ou « incertaine » (inspection de départ passée).
  attribution text not null default 'agence' check (attribution in ('location', 'agence', 'incertaine')),
  attributed_rental_id uuid references public.rentals (id) on delete set null,
  before_inspection_id uuid references public.inspections (id) on delete set null,
  after_inspection_id uuid references public.inspections (id) on delete set null,
  before_photo_id uuid references public.inspection_v2_photos (id) on delete set null,
  after_photo_id uuid references public.inspection_v2_photos (id) on delete set null,
  confirmed_by uuid references auth.users (id),
  confirmed_at timestamptz,
  created_at timestamptz not null default now(),
  check (attribution = 'incertaine' or (attribution = 'location') = (attributed_rental_id is not null))
);
create index if not exists vehicle_damages_vehicle_idx on public.vehicle_damages (vehicle_id, statut);
alter table public.vehicle_damages enable row level security;
create policy "vehicle_damages_select" on public.vehicle_damages for select using (public.is_agency_member(agency_id));
create policy "vehicle_damages_insert" on public.vehicle_damages for insert with check (public.is_agency_member(agency_id));
create policy "vehicle_damages_update" on public.vehicle_damages for update using (public.is_agency_member(agency_id));

-- ------------------------------------------------------------------ détections de l'IA
create table if not exists public.inspection_findings (
  id uuid primary key default gen_random_uuid(),
  inspection_id uuid not null references public.inspections (id) on delete cascade,
  agency_id uuid not null references public.agencies (id) on delete cascade,
  zone text not null,
  type text not null,
  gravite text not null default 'leger' check (gravite in ('leger', 'modere', 'grave')),
  confidence numeric(4, 3) not null check (confidence between 0 and 1),
  to_verify boolean not null default false,
  photo_id uuid references public.inspection_v2_photos (id) on delete set null,
  bbox jsonb,
  bbox_sha256 text,
  matches_damage_id uuid references public.vehicle_damages (id) on delete set null,
  decision text not null default 'propose' check (decision in ('propose', 'confirme', 'ecarte')),
  decided_by uuid references auth.users (id),
  decided_at timestamptz,
  decision_reason text,
  vehicle_damage_id uuid references public.vehicle_damages (id) on delete set null,
  -- Dommage ajouté À LA MAIN par une personne (et non proposé par l'IA) : marqué comme tel, visible comme tel par le propriétaire.
  manual boolean not null default false,
  created_at timestamptz not null default now()
);
create index if not exists inspection_findings_inspection_idx on public.inspection_findings (inspection_id, decision);
alter table public.inspection_findings enable row level security;
create policy "inspection_findings_select" on public.inspection_findings for select using (public.is_agency_member(agency_id));
create policy "inspection_findings_update" on public.inspection_findings for update using (public.is_agency_member(agency_id));

-- Écarter une détection demande une raison ; la décision porte toujours l'auteur et l'heure du serveur.
create or replace function public.stamp_finding_decision()
returns trigger
language plpgsql
as $$
begin
  if NEW.decision is distinct from OLD.decision and NEW.decision <> 'propose' then
    if NEW.decision = 'ecarte' and length(btrim(coalesce(NEW.decision_reason, ''))) < 3 then
      raise exception 'finding_reason_required';
    end if;
    NEW.decided_by := auth.uid();
    NEW.decided_at := now();
  end if;
  -- Les champs de la détection elle-même ne changent jamais : seule la décision évolue.
  if NEW.zone is distinct from OLD.zone or NEW.type is distinct from OLD.type or NEW.confidence is distinct from OLD.confidence
     or NEW.photo_id is distinct from OLD.photo_id or NEW.bbox is distinct from OLD.bbox then
    raise exception 'finding_immutable';
  end if;
  return NEW;
end;
$$;
drop trigger if exists trg_finding_decision on public.inspection_findings;
create trigger trg_finding_decision before update on public.inspection_findings for each row execute function public.stamp_finding_decision();

-- ------------------------------------------------------------------ journal : jamais modifié, jamais supprimé
create table if not exists public.inspection_audit (
  id uuid primary key default gen_random_uuid(),
  agency_id uuid not null references public.agencies (id) on delete cascade,
  inspection_id uuid not null references public.inspections (id) on delete cascade,
  actor_id uuid,
  action text not null check (length(action) between 1 and 60),
  details jsonb,
  at timestamptz not null default now()
);
create index if not exists inspection_audit_inspection_idx on public.inspection_audit (inspection_id, at);
alter table public.inspection_audit enable row level security;
create policy "inspection_audit_select" on public.inspection_audit for select using (public.is_agency_member(agency_id));
revoke insert, update, delete on public.inspection_audit from anon, authenticated;

create or replace function public.inspection_audit_immutable()
returns trigger
language plpgsql
as $$
begin
  raise exception 'inspection_audit_immutable';
end;
$$;
drop trigger if exists trg_inspection_audit_immutable on public.inspection_audit;
create trigger trg_inspection_audit_immutable before update or delete on public.inspection_audit for each row execute function public.inspection_audit_immutable();

-- Écriture dans le journal : réservée aux déclencheurs et aux fonctions serveur (auteur imposé par la session).
create or replace function public.audit_inspection(p_inspection_id uuid, p_action text, p_details jsonb default null)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_agency uuid;
begin
  select agency_id into v_agency from public.inspections where id = p_inspection_id;
  if v_agency is null then return; end if;
  insert into public.inspection_audit (agency_id, inspection_id, actor_id, action, details) values (v_agency, p_inspection_id, auth.uid(), p_action, p_details);
end;
$$;
revoke all on function public.audit_inspection(uuid, text, jsonb) from public, anon, authenticated;

-- ------------------------------------------------------------------ inspections v2 : heure du serveur, auteur, signature = verrou
create or replace function public.haversine_m(lat1 double precision, lon1 double precision, lat2 double precision, lon2 double precision)
returns double precision
language sql
immutable
as $$
  select 2 * 6371000 * asin(sqrt(power(sin(radians(lat2 - lat1) / 2), 2) + cos(radians(lat1)) * cos(radians(lat2)) * power(sin(radians(lon2 - lon1) / 2), 2)));
$$;

create or replace function public.inspection_v2_stamp()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_lat double precision;
  v_lon double precision;
begin
  if TG_OP = 'INSERT' then
    if NEW.version = 2 then
      NEW.etat := coalesce(NEW.etat, 'brouillon');
      NEW.started_at := now();                       -- l'heure vient du serveur, jamais du téléphone
      NEW.employee_id := coalesce(auth.uid(), NEW.employee_id);
      if NEW.device_started_at is not null and abs(extract(epoch from (NEW.device_started_at - now()))) > 600 then
        NEW.quality := NEW.quality || jsonb_build_object('clock_skew_seconds', round(extract(epoch from (NEW.device_started_at - now()))));
      end if;
      select latitude, longitude into v_lat, v_lon from public.agencies where id = NEW.agency_id;
      if NEW.latitude is not null and NEW.longitude is not null and v_lat is not null and v_lon is not null
         and public.haversine_m(NEW.latitude, NEW.longitude, v_lat, v_lon) > 2000 then
        NEW.quality := NEW.quality || jsonb_build_object('far_from_agency_m', round(public.haversine_m(NEW.latitude, NEW.longitude, v_lat, v_lon)));
      end if;
    end if;
    return NEW;
  end if;

  if OLD.version = 2 then
    if OLD.etat = 'signee' then
      raise exception 'inspection_signed_immutable';
    end if;
    if NEW.version is distinct from OLD.version or NEW.started_at is distinct from OLD.started_at or NEW.agency_id is distinct from OLD.agency_id
       or NEW.rental_id is distinct from OLD.rental_id or NEW.vehicle_id is distinct from OLD.vehicle_id or NEW.type is distinct from OLD.type then
      raise exception 'inspection_core_immutable';
    end if;
    if NEW.etat = 'analysee' and OLD.etat <> 'analysee' then NEW.finished_at := now(); end if;
    if NEW.etat = 'signee' then NEW.signed_at := now(); end if;
  end if;
  return NEW;
end;
$$;
drop trigger if exists trg_inspection_v2_stamp on public.inspections;
create trigger trg_inspection_v2_stamp before insert or update on public.inspections for each row execute function public.inspection_v2_stamp();

-- Journal automatique : création, analyse, signature.
create or replace function public.inspection_v2_audit()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if NEW.version <> 2 then return NEW; end if;
  if TG_OP = 'INSERT' then
    perform public.audit_inspection(NEW.id, 'inspection_created', jsonb_build_object('type', NEW.type::text, 'manual', NEW.manual));
  elsif NEW.etat is distinct from OLD.etat then
    perform public.audit_inspection(NEW.id, 'inspection_' || NEW.etat, jsonb_build_object('model', NEW.model_name, 'prompt', NEW.prompt_version));
  elsif NEW.kilometrage is distinct from OLD.kilometrage or NEW.fuel_eighths is distinct from OLD.fuel_eighths then
    perform public.audit_inspection(NEW.id, 'inspection_reading_changed', jsonb_build_object('km', jsonb_build_array(OLD.kilometrage, NEW.kilometrage), 'fuel_eighths', jsonb_build_array(OLD.fuel_eighths, NEW.fuel_eighths)));
  end if;
  return NEW;
end;
$$;
drop trigger if exists trg_inspection_v2_audit on public.inspections;
create trigger trg_inspection_v2_audit after insert or update on public.inspections for each row execute function public.inspection_v2_audit();

-- ------------------------------------------------------------------ photos v2 : heure serveur, jamais modifiées, jamais supprimées
create or replace function public.inspection_v2_photo_guard()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_version smallint;
  v_etat text;
begin
  if TG_OP = 'INSERT' then
    select version, etat into v_version, v_etat from public.inspections where id = NEW.inspection_id;
    if v_version is distinct from 2 then raise exception 'inspection_not_v2'; end if;
    if v_etat = 'signee' then raise exception 'inspection_signed_immutable'; end if;
    NEW.server_time := now();                      -- l'heure vient du serveur, jamais du téléphone
    return NEW;
  end if;
  if TG_OP = 'DELETE' then raise exception 'photo_immutable'; end if;
  -- Seule la validation par le serveur (qualité, face reconnue) peut changer ; le fichier, son empreinte, son heure et l'angle visé jamais.
  if NEW.url is distinct from OLD.url or NEW.sha256 is distinct from OLD.sha256 or NEW.server_time is distinct from OLD.server_time
     or NEW.angle is distinct from OLD.angle or NEW.seq is distinct from OLD.seq or NEW.inspection_id is distinct from OLD.inspection_id
     or NEW.storage_bucket is distinct from OLD.storage_bucket or NEW.kind is distinct from OLD.kind then
    raise exception 'photo_immutable';
  end if;
  select etat into v_etat from public.inspections where id = NEW.inspection_id;
  if v_etat = 'signee' then raise exception 'inspection_signed_immutable'; end if;
  return NEW;
end;
$$;
drop trigger if exists trg_inspection_v2_photo_guard on public.inspection_v2_photos;
create trigger trg_inspection_v2_photo_guard before insert or update or delete on public.inspection_v2_photos for each row execute function public.inspection_v2_photo_guard();

-- ------------------------------------------------------------------ bucket des preuves : AJOUT SEULEMENT
-- Chemin : {agency_id}/{inspection_id}/{sha256}.jpg (le nom porte l'empreinte). Aucune règle de modification ni de suppression :
-- personne ne peut remplacer ou effacer une preuve (seul le rôle service, côté serveur, peut écrire en dehors de ces règles).
insert into storage.buckets (id, name, public) values ('inspection-evidence', 'inspection-evidence', false) on conflict (id) do nothing;

drop policy if exists "inspection_evidence_select" on storage.objects;
create policy "inspection_evidence_select" on storage.objects
  for select using (bucket_id = 'inspection-evidence' and public.is_agency_member((storage.foldername(name))[1]::uuid));
drop policy if exists "inspection_evidence_insert" on storage.objects;
create policy "inspection_evidence_insert" on storage.objects
  for insert with check (bucket_id = 'inspection-evidence' and public.is_agency_member((storage.foldername(name))[1]::uuid));

-- ------------------------------------------------------------------ amorçage : dommages déjà confirmés dans les anciennes inspections
-- Un dommage confirmé à un RETOUR est attribué à la location ; un dommage confirmé à un DÉPART existait avant : « agence ».
-- Un même dommage (voiture, zone, type) n'est repris qu'une fois : la plus ancienne inspection. Rejouable sans doublon.
create or replace function public.seed_vehicle_damages_from_legacy()
returns int
language plpgsql
security definer
set search_path = public
as $$
declare
  v_count int;
begin
  insert into public.vehicle_damages (agency_id, vehicle_id, zone, type, gravite, statut, source, first_seen_inspection_id, attribution, attributed_rental_id, confirmed_by, confirmed_at)
  select distinct on (i.vehicle_id, d.zone, d.type)
    d.agency_id, i.vehicle_id, d.zone::text, d.type::text, d.gravite::text, 'actif', 'ancienne_inspection', i.id,
    case when i.type::text = 'retour' then 'location' else 'agence' end,
    case when i.type::text = 'retour' then i.rental_id else null end,
    d.valide_par, d.valide_le
  from public.damages d
  join public.inspections i on i.id = d.inspection_id
  where d.statut = 'confirme' and i.version = 1
    and not exists (select 1 from public.vehicle_damages vd where vd.vehicle_id = i.vehicle_id and vd.zone = d.zone::text and vd.type = d.type::text and vd.source = 'ancienne_inspection')
  order by i.vehicle_id, d.zone, d.type, i.date_inspection;
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;
revoke all on function public.seed_vehicle_damages_from_legacy() from public, anon, authenticated;

do $$ begin perform public.seed_vehicle_damages_from_legacy(); end $$;
