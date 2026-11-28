-- M3ak — modèles IA de l'inspection, réglés PAR ENTREPRISE depuis la console d'administration (admin-web), et résultats d'évaluation par modèle.
--
--  * agency_ocr_settings.photo_check_model : modèle du contrôle des photos pendant le tour (fonction validate-photo).
--  * agency_ocr_settings.inspection_model  : modèle de l'analyse complète (fonction inspect-vehicle).
--    Vide = valeur de secours des fonctions (secrets VALIDATE_MODEL / INSPECT_MODEL, puis valeurs par défaut du code).
--    Noms stables seulement : jamais « latest », préversion ou expérimental (le format est contrôlé ici ET dans les fonctions).
--  * ai_model_evaluations : résultats de `npm run eval:inspection` (rappel, précision, gravité, kilométrage, carburant, temps, coût), un enregistrement par
--    évaluation. Le serveur calcule « seuils atteints » (rappel ≥ 90 % ET kilométrage exact ≥ 95 %) : jamais fourni par l'appelant.
--  * Pour l'ANALYSE d'inspection, la console ne peut choisir qu'un modèle évalué ET qui a passé les seuils. Un modèle jamais évalué est
--    « non évalué » et exige une confirmation explicite ; un modèle évalué sous les seuils est refusé.
-- Lecture et écriture réservées à l'administrateur de la plateforme (fonctions SECURITY DEFINER) ; l'app ne les voit pas.

alter table public.agency_ocr_settings
  add column if not exists photo_check_model text,
  add column if not exists inspection_model text;
alter table public.agency_ocr_settings drop constraint if exists agency_ocr_photo_model_format;
alter table public.agency_ocr_settings drop constraint if exists agency_ocr_inspection_model_format;
alter table public.agency_ocr_settings
  add constraint agency_ocr_photo_model_format check (photo_check_model is null or (photo_check_model ~ '^gemini-\d+(\.\d+)?-(flash-lite|flash|pro)(-\d{3})?$')),
  add constraint agency_ocr_inspection_model_format check (inspection_model is null or (inspection_model ~ '^gemini-\d+(\.\d+)?-(flash-lite|flash|pro)(-\d{3})?$'));

create table if not exists public.ai_model_evaluations (
  id uuid primary key default gen_random_uuid(),
  model text not null check (model ~ '^gemini-\d+(\.\d+)?-(flash-lite|flash|pro)(-\d{3})?$'),
  prompt_version text not null,
  evaluated_at timestamptz not null default now(),
  pairs int not null check (pairs > 0),
  recall numeric check (recall between 0 and 1),
  "precision" numeric check ("precision" between 0 and 1),
  severity numeric check (severity between 0 and 1),
  odometer_exact numeric check (odometer_exact between 0 and 1),
  fuel_exact numeric check (fuel_exact between 0 and 1),
  avg_seconds numeric check (avg_seconds >= 0),
  avg_cost_usd numeric check (avg_cost_usd >= 0),
  passed boolean not null
);
create index if not exists ai_model_evaluations_model_idx on public.ai_model_evaluations (model, evaluated_at desc);
alter table public.ai_model_evaluations enable row level security;
revoke all on public.ai_model_evaluations from public, anon, authenticated;

-- Seuils (une seule définition, utilisée pour enregistrer le résultat ET pour proposer un modèle).
create or replace function public.ai_eval_passes(p_recall numeric, p_odometer_exact numeric)
returns boolean
language sql
immutable
as $$ select coalesce(p_recall >= 0.90 and p_odometer_exact >= 0.95, false) $$;
revoke all on function public.ai_eval_passes(numeric, numeric) from public, anon, authenticated;

-- Enregistrement d'une évaluation (script npm run eval:inspection avec la clé de service). Jamais depuis l'app.
create or replace function public.record_ai_evaluation(
  p_model text, p_prompt_version text, p_pairs int, p_recall numeric, p_precision numeric, p_severity numeric,
  p_odometer_exact numeric, p_fuel_exact numeric, p_avg_seconds numeric, p_avg_cost_usd numeric)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id uuid;
begin
  insert into public.ai_model_evaluations (model, prompt_version, pairs, recall, "precision", severity, odometer_exact, fuel_exact, avg_seconds, avg_cost_usd, passed)
  values (p_model, p_prompt_version, p_pairs, p_recall, p_precision, p_severity, p_odometer_exact, p_fuel_exact, p_avg_seconds, p_avg_cost_usd,
          public.ai_eval_passes(p_recall, p_odometer_exact))
  returning id into v_id;
  return v_id;
end;
$$;
revoke all on function public.record_ai_evaluation(text, text, int, numeric, numeric, numeric, numeric, numeric, numeric, numeric) from public, anon, authenticated;
grant execute on function public.record_ai_evaluation(text, text, int, numeric, numeric, numeric, numeric, numeric, numeric, numeric) to service_role;

-- Statut d'un modèle pour l'analyse d'inspection : « passed » | « failed » | « unevaluated » (d'après sa DERNIÈRE évaluation).
create or replace function public.ai_model_status(p_model text)
returns text
language sql
stable
set search_path = public
as $$
  select coalesce((select case when e.passed then 'passed' else 'failed' end from public.ai_model_evaluations e where e.model = p_model order by e.evaluated_at desc limit 1), 'unevaluated')
$$;
revoke all on function public.ai_model_status(text) from public, anon, authenticated;

-- Console : modèles connus avec leur dernière évaluation.
create or replace function public.admin_list_ai_models()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if not public.is_platform_admin() then raise exception 'not_allowed'; end if;
  return coalesce((
    select jsonb_agg(row_to_json(t) order by t.model)
    from (
      select m.model, public.ai_model_status(m.model) as status,
             e.prompt_version, e.evaluated_at, e.pairs, e.recall, e."precision", e.severity, e.odometer_exact, e.fuel_exact, e.avg_seconds, e.avg_cost_usd
        from (select model from public.ai_model_evaluations
              union select photo_check_model from public.agency_ocr_settings where photo_check_model is not null
              union select inspection_model from public.agency_ocr_settings where inspection_model is not null) m
        left join lateral (select * from public.ai_model_evaluations x where x.model = m.model order by x.evaluated_at desc limit 1) e on true
    ) t), '[]'::jsonb);
end;
$$;

-- Console : modèles réglés pour chaque entreprise.
create or replace function public.admin_agency_ai_models()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if not public.is_platform_admin() then raise exception 'not_allowed'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('agency_id', s.agency_id, 'photo_check_model', s.photo_check_model, 'inspection_model', s.inspection_model,
                                                        'inspection_model_status', case when s.inspection_model is null then null else public.ai_model_status(s.inspection_model) end))
                     from public.agency_ocr_settings s), '[]'::jsonb);
end;
$$;

-- Console : régler les deux modèles d'une entreprise (null = valeur de secours). Analyse d'inspection : seulement un modèle qui a passé les seuils ;
-- un modèle jamais évalué exige p_confirm_unevaluated = true ; un modèle évalué sous les seuils est refusé.
create or replace function public.admin_set_ai_models(p_agency_id uuid, p_photo_model text, p_inspection_model text, p_confirm_unevaluated boolean default false)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_status text;
begin
  if not public.is_platform_admin() then raise exception 'not_allowed'; end if;
  if not exists (select 1 from public.agencies where id = p_agency_id) then raise exception 'agency_not_found'; end if;
  p_photo_model := nullif(btrim(coalesce(p_photo_model, '')), '');
  p_inspection_model := nullif(btrim(coalesce(p_inspection_model, '')), '');
  if p_photo_model is not null and p_photo_model !~ '^gemini-\d+(\.\d+)?-(flash-lite|flash|pro)(-\d{3})?$' then raise exception 'invalid_model'; end if;
  if p_inspection_model is not null then
    if p_inspection_model !~ '^gemini-\d+(\.\d+)?-(flash-lite|flash|pro)(-\d{3})?$' then raise exception 'invalid_model'; end if;
    v_status := public.ai_model_status(p_inspection_model);
    if v_status = 'failed' then raise exception 'model_below_thresholds'; end if;
    if v_status = 'unevaluated' and not coalesce(p_confirm_unevaluated, false) then raise exception 'model_not_evaluated'; end if;
  end if;

  insert into public.agency_ocr_settings (agency_id, photo_check_model, inspection_model) values (p_agency_id, p_photo_model, p_inspection_model)
  on conflict (agency_id) do update set photo_check_model = excluded.photo_check_model, inspection_model = excluded.inspection_model, updated_at = now();

  insert into public.agency_audit_log (agency_id, actor_id, actor_name, action, target_label, details)
  values (p_agency_id, auth.uid(), 'Administration M3AK', 'ai_models_set', 'Modèles IA de l''inspection',
          jsonb_build_object('photo_check_model', p_photo_model, 'inspection_model', p_inspection_model, 'inspection_status', coalesce(v_status, 'default'), 'confirmed_unevaluated', coalesce(p_confirm_unevaluated, false) and v_status = 'unevaluated'));
end;
$$;

revoke all on function public.admin_list_ai_models(), public.admin_agency_ai_models(), public.admin_set_ai_models(uuid, text, text, boolean) from public, anon;
grant execute on function public.admin_list_ai_models(), public.admin_agency_ai_models(), public.admin_set_ai_models(uuid, text, text, boolean) to authenticated;
