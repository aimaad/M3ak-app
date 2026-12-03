-- M3ak — plafond journalier d'appels IA pour l'inspection (audit de sécurité) : un compte compromis ne peut plus consommer sans limite le quota Google de l'agence.
--
-- Trois compteurs, sur les 24 DERNIÈRES HEURES (fenêtre glissante) et par agence :
--   * photo_check : contrôle d'une photo pendant le tour (fonction validate-photo) ;
--   * inspection  : analyse complète d'une inspection (fonction inspect-vehicle) ;
--   * ai_lab      : essais du banc d'essai (fonction test-ai-photo).
-- Valeurs par défaut pour toute la plateforme, modifiables par un administrateur de la plateforme dans la console admin ; chaque agence peut avoir sa propre valeur
-- (vide = valeur par défaut). Jamais « illimité » : de 1 à 100 000. Le contrôle est fait par le SERVEUR (fonction ai_quota, réservée au rôle service).

create table if not exists public.platform_ai_limits (
  id int primary key default 1 check (id = 1),
  photo_check_per_day int not null default 800 check (photo_check_per_day between 1 and 100000),
  inspection_per_day int not null default 60 check (inspection_per_day between 1 and 100000),
  lab_per_day int not null default 40 check (lab_per_day between 1 and 100000),
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users (id)
);
insert into public.platform_ai_limits (id) values (1) on conflict (id) do nothing;
alter table public.platform_ai_limits enable row level security;  -- aucune politique : lecture et écriture seulement par les fonctions ci-dessous
revoke all on public.platform_ai_limits from public, anon, authenticated;

alter table public.agency_ocr_settings
  add column if not exists photo_check_limit int check (photo_check_limit is null or photo_check_limit between 1 and 100000),
  add column if not exists inspection_limit int check (inspection_limit is null or inspection_limit between 1 and 100000),
  add column if not exists lab_limit int check (lab_limit is null or lab_limit between 1 and 100000);

alter table public.ocr_usage_events drop constraint if exists ocr_usage_events_document_type_check;
alter table public.ocr_usage_events
  add constraint ocr_usage_events_document_type_check check (document_type in ('permis', 'carte_grise', 'insights', 'contrat_modele', 'chat', 'assurance', 'visite_technique', 'photo_check', 'inspection', 'ai_lab'));
create index if not exists ocr_usage_events_quota_idx on public.ocr_usage_events (agency_id, document_type, created_at desc);

-- Les nouveaux types ne sont PAS des « documents lus » dans le tableau de bord : ils ont leur propre compteur (inspection_calls).
create or replace function public.admin_ocr_overview(p_from timestamp with time zone DEFAULT NULL::timestamp with time zone, p_to timestamp with time zone DEFAULT NULL::timestamp with time zone)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  pricing public.platform_ocr_pricing;
begin
  if not public.is_platform_admin() then
    raise exception 'not_allowed';
  end if;
  select * into pricing from public.platform_ocr_pricing where id = 1;

  return jsonb_build_object(
    'pricing', jsonb_build_object(
      'input_usd_per_million', pricing.input_usd_per_million,
      'output_usd_per_million', pricing.output_usd_per_million,
      'usd_to_mad', pricing.usd_to_mad
    ),
    'agencies', coalesce((
      select jsonb_agg(row_json order by nom)
      from (
        select
          a.nom,
          jsonb_build_object(
            'agency_id', a.id,
            'nom', a.nom,
            'ville', a.ville,
            'created_at', a.created_at,
            'members', (select count(*) from public.agency_members m where m.agency_id = a.id),
            'key_set', s.gemini_api_key is not null,
            'key_last4', case when s.gemini_api_key is not null then right(s.gemini_api_key, 4) end,
            'key_tier', coalesce(s.key_tier, 'free'),
            'cloud_enabled', coalesce(s.cloud_enabled and s.gemini_api_key is not null, false),
            'insights_enabled', coalesce(s.insights_enabled and s.gemini_api_key is not null, false),
            'key_updated_at', s.key_updated_at,
            'scans', coalesce(u.scans, 0),
            'scans_ok', coalesce(u.scans_ok, 0),
            'scans_failed', coalesce(u.scans_failed, 0),
            'insights_calls', coalesce(u.insights_calls, 0),
            'chat_calls', coalesce(u.chat_calls, 0),
            'inspection_calls', coalesce(u.inspection_calls, 0),
            'input_tokens', coalesce(u.input_tokens, 0),
            'output_tokens', coalesce(u.output_tokens, 0),
            'last_scan_at', u.last_scan_at,
            'cost_usd', case
              when coalesce(s.key_tier, 'free') = 'free' then 0
              when pricing.input_usd_per_million is null or pricing.output_usd_per_million is null then null
              else round((coalesce(u.input_tokens, 0) * pricing.input_usd_per_million
                        + coalesce(u.output_tokens, 0) * pricing.output_usd_per_million) / 1000000.0, 4)
            end
          ) as row_json
        from public.agencies a
        left join public.agency_ocr_settings s on s.agency_id = a.id
        left join lateral (
          select count(*) filter (where e.document_type not in ('insights', 'chat', 'photo_check', 'inspection', 'ai_lab')) as scans,
                 count(*) filter (where e.document_type not in ('insights', 'chat', 'photo_check', 'inspection', 'ai_lab') and e.ok) as scans_ok,
                 count(*) filter (where e.document_type not in ('insights', 'chat', 'photo_check', 'inspection', 'ai_lab') and not e.ok) as scans_failed,
                 count(*) filter (where e.document_type = 'insights') as insights_calls,
                 count(*) filter (where e.document_type = 'chat') as chat_calls,
                 count(*) filter (where e.document_type in ('photo_check', 'inspection', 'ai_lab')) as inspection_calls,
                 sum(e.input_tokens) as input_tokens,
                 sum(e.output_tokens) as output_tokens,
                 max(e.created_at) as last_scan_at
          from public.ocr_usage_events e
          where e.agency_id = a.id
            and (p_from is null or e.created_at >= p_from)
            and (p_to is null or e.created_at < p_to)
        ) u on true
      ) t
    ), '[]'::jsonb)
  );
end;
$function$;

-- Contrôle fait par les fonctions serveur (rôle service) AVANT chaque appel à l'IA.
create or replace function public.ai_quota(p_agency_id uuid, p_kind text)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_limit int;
  v_used int;
begin
  if p_kind not in ('photo_check', 'inspection', 'ai_lab') then
    raise exception 'invalid_kind';
  end if;
  select case p_kind when 'photo_check' then coalesce(s.photo_check_limit, l.photo_check_per_day)
                     when 'inspection' then coalesce(s.inspection_limit, l.inspection_per_day)
                     else coalesce(s.lab_limit, l.lab_per_day) end
    into v_limit
    from public.platform_ai_limits l
    left join public.agency_ocr_settings s on s.agency_id = p_agency_id
    where l.id = 1;
  select count(*) into v_used from public.ocr_usage_events
    where agency_id = p_agency_id and document_type = p_kind and created_at > now() - interval '24 hours';
  return jsonb_build_object('allowed', v_used < v_limit, 'used', v_used, 'limit', v_limit);
end;
$$;
revoke all on function public.ai_quota(uuid, text) from public, anon, authenticated;
grant execute on function public.ai_quota(uuid, text) to service_role;

-- Console admin : lecture des valeurs par défaut, des valeurs propres à chaque agence et de l'usage des dernières 24 h.
create or replace function public.admin_get_ai_limits()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if not public.is_platform_admin() then raise exception 'not_allowed'; end if;
  return jsonb_build_object(
    'defaults', (select jsonb_build_object('photo_check', l.photo_check_per_day, 'inspection', l.inspection_per_day, 'lab', l.lab_per_day) from public.platform_ai_limits l where l.id = 1),
    'agencies', coalesce((
      select jsonb_agg(jsonb_build_object(
        'agency_id', a.id, 'nom', a.nom,
        'photo_check', s.photo_check_limit, 'inspection', s.inspection_limit, 'lab', s.lab_limit,
        'used_photo_check', coalesce(u.photo_check, 0), 'used_inspection', coalesce(u.inspection, 0), 'used_lab', coalesce(u.lab, 0)
      ) order by a.nom)
      from public.agencies a
      left join public.agency_ocr_settings s on s.agency_id = a.id
      left join lateral (
        select count(*) filter (where e.document_type = 'photo_check') as photo_check,
               count(*) filter (where e.document_type = 'inspection') as inspection,
               count(*) filter (where e.document_type = 'ai_lab') as lab
          from public.ocr_usage_events e where e.agency_id = a.id and e.created_at > now() - interval '24 hours'
      ) u on true
    ), '[]'::jsonb));
end;
$$;
revoke all on function public.admin_get_ai_limits() from public, anon;
grant execute on function public.admin_get_ai_limits() to authenticated;

create or replace function public.admin_set_ai_limits(p_photo_check int, p_inspection int, p_lab int)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_platform_admin() then raise exception 'not_allowed'; end if;
  if p_photo_check is null or p_inspection is null or p_lab is null
     or p_photo_check not between 1 and 100000 or p_inspection not between 1 and 100000 or p_lab not between 1 and 100000 then
    raise exception 'invalid_limit';
  end if;
  update public.platform_ai_limits
    set photo_check_per_day = p_photo_check, inspection_per_day = p_inspection, lab_per_day = p_lab, updated_at = now(), updated_by = auth.uid()
    where id = 1;
end;
$$;
revoke all on function public.admin_set_ai_limits(int, int, int) from public, anon;
grant execute on function public.admin_set_ai_limits(int, int, int) to authenticated;

-- Valeur propre à une agence (vide = valeur par défaut de la plateforme). L'agence doit déjà avoir une ligne de réglages IA (clé configurée).
create or replace function public.admin_set_agency_ai_limits(p_agency_id uuid, p_photo_check int, p_inspection int, p_lab int)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_platform_admin() then raise exception 'not_allowed'; end if;
  if (p_photo_check is not null and p_photo_check not between 1 and 100000)
     or (p_inspection is not null and p_inspection not between 1 and 100000)
     or (p_lab is not null and p_lab not between 1 and 100000) then
    raise exception 'invalid_limit';
  end if;
  if not exists (select 1 from public.agency_ocr_settings where agency_id = p_agency_id) then
    raise exception 'agency_not_found';
  end if;
  update public.agency_ocr_settings
    set photo_check_limit = p_photo_check, inspection_limit = p_inspection, lab_limit = p_lab
    where agency_id = p_agency_id;
  perform public.audit_event(p_agency_id, 'ai_limits_changed', null, jsonb_build_object('photo_check', p_photo_check, 'inspection', p_inspection, 'lab', p_lab));
end;
$$;
revoke all on function public.admin_set_agency_ai_limits(uuid, int, int, int) from public, anon;
grant execute on function public.admin_set_agency_ai_limits(uuid, int, int, int) to authenticated;
