-- Modèles IA par entreprise (migration 0111) : réglés par l'administrateur de la plateforme ; analyse d'inspection seulement avec un modèle qui a passé les seuils
-- (rappel ≥ 90 %, kilométrage exact ≥ 95 %) ; « non évalué » exige une confirmation ; une entreprise ne peut ni lire ni écrire ces réglages.
\set ON_ERROR_STOP off
create temp table res (n serial, name text, ok boolean, detail text);
grant all on res to authenticated, anon, service_role;
grant usage, select on sequence res_n_seq to authenticated, anon, service_role;
create function pg_temp.as_user(u text) returns void language plpgsql as $$ begin perform set_config('request.jwt.claim.sub', u, false); end $$;
create function pg_temp.ck(label text, cond boolean, detail text default '') returns void language plpgsql as $$ begin insert into res(name, ok, detail) values (label, coalesce(cond, false), detail); end $$;
create function pg_temp.try(label text, stmt text, expect text default null) returns void language plpgsql as $$
begin
  begin
    execute stmt;
    insert into res(name, ok, detail) values (label, expect is null, case when expect is null then '' else 'aucune erreur (attendu : ' || expect || ')' end);
  exception when others then
    insert into res(name, ok, detail) values (label, expect is not null and sqlerrm like '%' || expect || '%', sqlerrm);
  end;
end $$;
grant execute on function pg_temp.as_user(text), pg_temp.ck(text, boolean, text), pg_temp.try(text, text, text) to authenticated, anon, service_role;

set session_replication_role = replica;
insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000000a1', 'owner@x.test'), ('00000000-0000-0000-0000-0000000000ad', 'admin@x.test');
insert into agencies (id, nom, ville, created_by) values ('aaaaaaaa-0000-0000-0000-000000000001', 'Agence A', 'Casablanca', '00000000-0000-0000-0000-0000000000a1');
insert into agency_members (agency_id, user_id, role, nom_complet) values ('aaaaaaaa-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000a1', 'owner', 'Owner');
insert into platform_admins (user_id) values ('00000000-0000-0000-0000-0000000000ad');
set session_replication_role = origin;

-- Évaluations enregistrées avec la clé de service (rôle postgres ici) : le serveur calcule « seuils atteints ».
select public.record_ai_evaluation('gemini-2.5-pro', 'v1', 15, 0.93, 0.80, 0.70, 0.97, 0.90, 12.5, 0.031);
select public.record_ai_evaluation('gemini-2.5-flash-lite', 'v1', 15, 0.85, 0.80, 0.70, 0.99, 0.90, 3.0, 0.002);
select public.record_ai_evaluation('gemini-2.5-flash', 'v1', 15, 0.95, 0.80, 0.70, 0.90, 0.90, 6.0, 0.008);
select pg_temp.ck('seuils calculés par le serveur : rappel 93 % + km 97 % → passé', (select passed from ai_model_evaluations where model = 'gemini-2.5-pro'));
select pg_temp.ck('rappel 85 % → refusé', (select not passed from ai_model_evaluations where model = 'gemini-2.5-flash-lite'));
select pg_temp.ck('km exact 90 % → refusé', (select not passed from ai_model_evaluations where model = 'gemini-2.5-flash'));
select pg_temp.ck('statuts : passé / refusé / non évalué', public.ai_model_status('gemini-2.5-pro') = 'passed' and public.ai_model_status('gemini-2.5-flash') = 'failed' and public.ai_model_status('gemini-3-flash') = 'unevaluated');
select public.record_ai_evaluation('gemini-2.5-flash', 'v2', 15, 0.96, 0.80, 0.70, 0.96, 0.90, 6.0, 0.008);
select pg_temp.ck('c''est la DERNIÈRE évaluation qui compte', public.ai_model_status('gemini-2.5-flash') = 'passed');
select public.record_ai_evaluation('gemini-2.5-flash', 'v3', 15, 0.80, 0.80, 0.70, 0.96, 0.90, 6.0, 0.008);
select pg_temp.ck('une régression ultérieure retire l''accord', public.ai_model_status('gemini-2.5-flash') = 'failed');

set role authenticated;
-- ===== Une entreprise (propriétaire) ne peut ni lire, ni écrire, ni enregistrer d'évaluation
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a1');
select pg_temp.try('propriétaire : ne règle pas les modèles', $$select public.admin_set_ai_models('aaaaaaaa-0000-0000-0000-000000000001', 'gemini-2.5-flash-lite', 'gemini-2.5-pro')$$, 'not_allowed');
select pg_temp.try('propriétaire : ne lit pas la liste des modèles', $$select public.admin_list_ai_models()$$, 'not_allowed');
select pg_temp.try('propriétaire : ne lit pas les réglages des entreprises', $$select public.admin_agency_ai_models()$$, 'not_allowed');
select pg_temp.try('propriétaire : n''enregistre pas d''évaluation', $$select public.record_ai_evaluation('gemini-2.5-pro', 'v9', 1, 1, 1, 1, 1, 1, 1, 1)$$, 'permission denied');
select pg_temp.try('propriétaire : ne lit pas la table des évaluations', $$select * from public.ai_model_evaluations$$, 'permission denied');
select pg_temp.try('propriétaire : ne modifie pas la table directement', $$update public.agency_ocr_settings set inspection_model = 'gemini-2.5-pro'$$, 'permission denied');

-- ===== L'administrateur de la plateforme
select pg_temp.as_user('00000000-0000-0000-0000-0000000000ad');
select pg_temp.try('analyse : modèle qui a passé les seuils → accepté', $$select public.admin_set_ai_models('aaaaaaaa-0000-0000-0000-000000000001', 'gemini-2.5-flash-lite', 'gemini-2.5-pro')$$);
reset role;
select pg_temp.ck('réglage enregistré', (select inspection_model = 'gemini-2.5-pro' and photo_check_model = 'gemini-2.5-flash-lite' from agency_ocr_settings where agency_id = 'aaaaaaaa-0000-0000-0000-000000000001'));
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-0000000000ad');
select pg_temp.try('analyse : modèle évalué sous les seuils → refusé (même avec confirmation)', $$select public.admin_set_ai_models('aaaaaaaa-0000-0000-0000-000000000001', null, 'gemini-2.5-flash-lite', true)$$, 'model_below_thresholds');
select pg_temp.try('analyse : modèle jamais évalué → refusé sans confirmation', $$select public.admin_set_ai_models('aaaaaaaa-0000-0000-0000-000000000001', null, 'gemini-3-flash')$$, 'model_not_evaluated');
reset role;
select pg_temp.ck('refus : l''ancien réglage reste', (select inspection_model = 'gemini-2.5-pro' from agency_ocr_settings where agency_id = 'aaaaaaaa-0000-0000-0000-000000000001'));
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-0000000000ad');
select pg_temp.try('analyse : modèle jamais évalué → accepté avec confirmation explicite', $$select public.admin_set_ai_models('aaaaaaaa-0000-0000-0000-000000000001', null, 'gemini-3-flash', true)$$);
reset role;
select pg_temp.ck('journal : la confirmation « non évalué » est tracée', (select details ->> 'confirmed_unevaluated' = 'true' and details ->> 'inspection_status' = 'unevaluated' from agency_audit_log where action = 'ai_models_set' order by created_at desc limit 1));
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-0000000000ad');
select pg_temp.try('nom instable (latest) refusé', $$select public.admin_set_ai_models('aaaaaaaa-0000-0000-0000-000000000001', 'gemini-flash-latest', null)$$, 'invalid_model');
select pg_temp.try('préversion refusée', $$select public.admin_set_ai_models('aaaaaaaa-0000-0000-0000-000000000001', null, 'gemini-2.5-pro-preview', true)$$, 'invalid_model');
select pg_temp.try('entreprise inconnue refusée', $$select public.admin_set_ai_models('aaaaaaaa-0000-0000-0000-0000000000ff', null, null)$$, 'agency_not_found');
select pg_temp.try('contrôle des photos : pas besoin d''évaluation', $$select public.admin_set_ai_models('aaaaaaaa-0000-0000-0000-000000000001', 'gemini-2.5-flash', 'gemini-2.5-pro')$$);
select pg_temp.try('vider les deux réglages (valeurs de secours)', $$select public.admin_set_ai_models('aaaaaaaa-0000-0000-0000-000000000001', null, '')$$);
reset role;
select pg_temp.ck('réglages vides', (select photo_check_model is null and inspection_model is null from agency_ocr_settings where agency_id = 'aaaaaaaa-0000-0000-0000-000000000001'));
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-0000000000ad');
reset role;
select pg_temp.ck('réglage sans clé : aucune clé ni activation créées', (select gemini_api_key is null and cloud_enabled = false from agency_ocr_settings where agency_id = 'aaaaaaaa-0000-0000-0000-000000000001'));
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-0000000000ad');
select public.admin_set_ai_models('aaaaaaaa-0000-0000-0000-000000000001', 'gemini-2.5-flash-lite', 'gemini-2.5-pro');
select pg_temp.ck('liste : chaque modèle avec son statut et sa dernière évaluation', (select count(*) = 3 and bool_or(x ->> 'model' = 'gemini-2.5-pro' and x ->> 'status' = 'passed' and (x ->> 'recall')::numeric = 0.93) and bool_or(x ->> 'model' = 'gemini-2.5-flash' and x ->> 'status' = 'failed') and bool_or(x ->> 'model' = 'gemini-2.5-flash-lite') from jsonb_array_elements(public.admin_list_ai_models()) x));
select pg_temp.ck('réglages par entreprise visibles de l''administrateur', (select (x ->> 'inspection_model') = 'gemini-2.5-pro' and x ->> 'inspection_model_status' = 'passed' from jsonb_array_elements(public.admin_agency_ai_models()) x where x ->> 'agency_id' = 'aaaaaaaa-0000-0000-0000-000000000001'));

reset role;
select pg_temp.try('la base refuse un nom « latest » même en écriture directe', $$update agency_ocr_settings set inspection_model = 'gemini-flash-latest'$$, 'agency_ocr_inspection_model_format');
select pg_temp.try('anonyme : aucune des fonctions', $$set role anon; select public.admin_list_ai_models()$$, 'permission denied');
reset role;
select case when ok then 'OK  ' else 'FAIL' end as r, name, case when ok then '' else detail end as detail from res order by n;
