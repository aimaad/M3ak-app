-- Tests SQL : plafond journalier d'appels IA de l'inspection (migration 0123), modifiable par l'administrateur de la plateforme.
\set ON_ERROR_STOP off
create temp table res (n serial, name text, ok boolean, detail text);
grant all on res to authenticated;
grant usage, select on sequence res_n_seq to authenticated;
create function pg_temp.as_user(u text) returns void language plpgsql as $$ begin perform set_config('request.jwt.claim.sub', u, false); end $$;
create function pg_temp.try(label text, stmt text, expect text default null) returns void
language plpgsql as $$
begin
  begin
    execute stmt;
    insert into res(name, ok, detail) values (label, expect is null, case when expect is null then '' else 'aucune erreur (attendu : ' || expect || ')' end);
  exception when others then
    insert into res(name, ok, detail) values (label, expect is not null and sqlerrm like '%' || expect || '%', sqlerrm);
  end;
end $$;
create function pg_temp.ck(label text, cond boolean) returns void language plpgsql as $$ begin insert into res(name, ok, detail) values (label, coalesce(cond, false), ''); end $$;
grant execute on function pg_temp.as_user(text), pg_temp.try(text, text, text), pg_temp.ck(text, boolean) to authenticated;

set session_replication_role = replica;
insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000000a1', 'own@x.test'), ('00000000-0000-0000-0000-0000000000f1', 'admin@x.test');
insert into platform_admins (user_id) values ('00000000-0000-0000-0000-0000000000f1');
insert into agencies (id, nom, created_by) values ('aaaaaaaa-0000-0000-0000-000000000001', 'Agence A', '00000000-0000-0000-0000-0000000000a1'), ('bbbbbbbb-0000-0000-0000-000000000002', 'Agence B', '00000000-0000-0000-0000-0000000000a1');
insert into agency_members (agency_id, user_id, role, nom_complet) values ('aaaaaaaa-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000a1', 'owner', 'Propriétaire');
insert into agency_ocr_settings (agency_id) values ('aaaaaaaa-0000-0000-0000-000000000001'), ('bbbbbbbb-0000-0000-0000-000000000002');
set session_replication_role = origin;

select pg_temp.ck('valeurs par défaut : 800 contrôles de photo, 60 analyses, 40 essais par jour',
  (select photo_check_per_day = 800 and inspection_per_day = 60 and lab_per_day = 40 from platform_ai_limits where id = 1));
select pg_temp.ck('sans usage : autorisé, 0 utilisé, plafond 800', (select (q->>'allowed')::boolean and (q->>'used')::int = 0 and (q->>'limit')::int = 800 from (select public.ai_quota('aaaaaaaa-0000-0000-0000-000000000001', 'photo_check') as q) t));

-- usage : 3 appels récents + 1 appel de plus de 24 h (ne compte pas) + 1 autre agence (ne compte pas)
insert into ocr_usage_events (agency_id, document_type, ok) values
  ('aaaaaaaa-0000-0000-0000-000000000001', 'inspection', true), ('aaaaaaaa-0000-0000-0000-000000000001', 'inspection', false), ('aaaaaaaa-0000-0000-0000-000000000001', 'inspection', true),
  ('bbbbbbbb-0000-0000-0000-000000000002', 'inspection', true), ('aaaaaaaa-0000-0000-0000-000000000001', 'permis', true);
insert into ocr_usage_events (agency_id, document_type, ok, created_at) values ('aaaaaaaa-0000-0000-0000-000000000001', 'inspection', true, now() - interval '25 hours');
select pg_temp.ck('l''usage compte les 3 appels des dernières 24 h de CETTE agence, ni le plus ancien, ni l''autre agence, ni un autre type',
  (select (q->>'used')::int = 3 from (select public.ai_quota('aaaaaaaa-0000-0000-0000-000000000001', 'inspection') as q) t));

update agency_ocr_settings set inspection_limit = 3 where agency_id = 'aaaaaaaa-0000-0000-0000-000000000001';
select pg_temp.ck('plafond propre à l''agence atteint (3 sur 3) : refusé', (select not (q->>'allowed')::boolean and (q->>'limit')::int = 3 from (select public.ai_quota('aaaaaaaa-0000-0000-0000-000000000001', 'inspection') as q) t));
select pg_temp.ck('l''autre agence garde le plafond par défaut : autorisée', (select (q->>'allowed')::boolean and (q->>'limit')::int = 60 from (select public.ai_quota('bbbbbbbb-0000-0000-0000-000000000002', 'inspection') as q) t));
update agency_ocr_settings set inspection_limit = null where agency_id = 'aaaaaaaa-0000-0000-0000-000000000001';
select pg_temp.try('un type inconnu est refusé', $$select public.ai_quota('aaaaaaaa-0000-0000-0000-000000000001', 'chat')$$, 'invalid_kind');

-- tableau de bord : les nouveaux types ne sont pas des « documents lus »
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-0000000000f1');
select pg_temp.ck('tableau de bord (toute la période) : 1 document lu (le permis), 4 appels d''inspection comptés à part',
  (select (e->>'scans')::int = 1 and (e->>'inspection_calls')::int = 4 from (select jsonb_array_elements(public.admin_ocr_overview(null, null)->'agencies') as e) t where e->>'agency_id' = 'aaaaaaaa-0000-0000-0000-000000000001'));

-- droits : seul l'administrateur de la plateforme règle les plafonds ; le plafond lui-même n'est pas appelable depuis l'application
select pg_temp.try('administrateur : lire les plafonds', $$select public.admin_get_ai_limits()$$);
select pg_temp.try('administrateur : changer les valeurs par défaut', $$select public.admin_set_ai_limits(500, 30, 20)$$);
select pg_temp.try('administrateur : valeur 0 refusée', $$select public.admin_set_ai_limits(0, 30, 20)$$, 'invalid_limit');
select pg_temp.try('administrateur : valeur trop grande refusée', $$select public.admin_set_ai_limits(500, 100001, 20)$$, 'invalid_limit');
select pg_temp.try('administrateur : valeur vide refusée (jamais illimité)', $$select public.admin_set_ai_limits(500, null, 20)$$, 'invalid_limit');
select pg_temp.try('administrateur : plafond propre à une agence', $$select public.admin_set_agency_ai_limits('aaaaaaaa-0000-0000-0000-000000000001', 100, 5, null)$$);
select pg_temp.try('administrateur : agence inconnue refusée', $$select public.admin_set_agency_ai_limits('cccccccc-0000-0000-0000-000000000003', 100, 5, null)$$, 'agency_not_found');
select pg_temp.try('administrateur : valeur propre invalide refusée', $$select public.admin_set_agency_ai_limits('aaaaaaaa-0000-0000-0000-000000000001', 0, 5, null)$$, 'invalid_limit');
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a1');
select pg_temp.try('SÉCURITÉ : un propriétaire d''agence ne peut pas lire les plafonds de la plateforme', $$select public.admin_get_ai_limits()$$, 'not_allowed');
select pg_temp.try('SÉCURITÉ : un propriétaire d''agence ne peut pas relever son propre plafond', $$select public.admin_set_agency_ai_limits('aaaaaaaa-0000-0000-0000-000000000001', 100000, 100000, 100000)$$, 'not_allowed');
select pg_temp.try('SÉCURITÉ : ni les valeurs par défaut', $$select public.admin_set_ai_limits(100000, 100000, 100000)$$, 'not_allowed');
select pg_temp.try('SÉCURITÉ : ai_quota n''est pas appelable depuis l''application', $$select public.ai_quota('aaaaaaaa-0000-0000-0000-000000000001', 'photo_check')$$, 'permission denied');
select pg_temp.try('SÉCURITÉ : la table des plafonds est illisible depuis l''application', $$select * from platform_ai_limits$$, 'permission denied');
select pg_temp.try('SÉCURITÉ : et non modifiable', $$update platform_ai_limits set photo_check_per_day = 100000$$, 'permission denied');
reset role;
select pg_temp.ck('les plafonds de l''agence A : 100 / 5 / par défaut, relevés par l''administrateur seulement', (select photo_check_limit = 100 and inspection_limit = 5 and lab_limit is null from agency_ocr_settings where agency_id = 'aaaaaaaa-0000-0000-0000-000000000001'));
select pg_temp.ck('les valeurs par défaut sont restées celles de l''administrateur (500 / 30 / 20)', (select photo_check_per_day = 500 and inspection_per_day = 30 and lab_per_day = 20 from platform_ai_limits where id = 1));

select case when ok then 'OK  ' else 'FAIL' end as r, name, case when ok then '' else detail end as detail from res order by n;
