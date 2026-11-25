-- Tests SQL : « Valider l'état » d'une inspection v2 (migration 0091).
-- À exécuter sur une base locale APRÈS supabase/tests/run-local.sh (stub + migrations).

\set ON_ERROR_STOP off
create temp table res (n serial, name text, ok boolean, detail text);
grant all on res to authenticated;
grant usage, select on sequence res_n_seq to authenticated;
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
grant execute on function pg_temp.as_user(text), pg_temp.ck(text, boolean, text), pg_temp.try(text, text, text) to authenticated;

set session_replication_role = replica;
insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000000a1', 'owner@x.test');
insert into agencies (id, nom, created_by, latitude, longitude) values ('aaaaaaaa-0000-0000-0000-000000000001', 'Agence A', '00000000-0000-0000-0000-0000000000a1', 33.5731, -7.5898);
insert into agency_members (agency_id, user_id, role, nom_complet) values ('aaaaaaaa-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000a1', 'owner', 'Owner');
insert into customers (id, agency_id, nom_complet, telephone) values ('c1000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'Client Un', '0661000001');
insert into vehicles (id, agency_id, immatriculation, marque, modele, prix_jour) values ('f1000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', '1-A-1', 'Dacia', 'Logan', 300);
insert into rentals (id, agency_id, vehicle_id, customer_id, statut, date_debut_prevue, date_fin_prevue) values
  ('a1000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'f1000000-0000-0000-0000-000000000001', 'c1000000-0000-0000-0000-000000000001', 'confirmee', now() + interval '1 day', now() + interval '3 days'),
  ('a1000000-0000-0000-0000-000000000002', 'aaaaaaaa-0000-0000-0000-000000000001', 'f1000000-0000-0000-0000-000000000001', 'c1000000-0000-0000-0000-000000000001', 'terminee', now() - interval '20 days', now() - interval '10 days');
-- inspection de départ (v2) avec 2 détections, une inspection de retour (v2) avec 1 détection
insert into inspections (id, agency_id, rental_id, vehicle_id, type, version) values
  ('12000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'a1000000-0000-0000-0000-000000000001', 'f1000000-0000-0000-0000-000000000001', 'depart', 2),
  ('12000000-0000-0000-0000-000000000002', 'aaaaaaaa-0000-0000-0000-000000000001', 'a1000000-0000-0000-0000-000000000002', 'f1000000-0000-0000-0000-000000000001', 'retour', 2);
set session_replication_role = replica;
insert into inspection_findings (id, inspection_id, agency_id, zone, type, gravite, confidence, decision) values
  ('f0000000-0000-0000-0000-000000000001', '12000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'capot', 'rayure', 'leger', 0.9, 'propose'),
  ('f0000000-0000-0000-0000-000000000002', '12000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'toit', 'bosse', 'modere', 0.8, 'propose'),
  ('f0000000-0000-0000-0000-000000000003', '12000000-0000-0000-0000-000000000002', 'aaaaaaaa-0000-0000-0000-000000000001', 'pare_choc_arriere', 'rayure', 'grave', 0.95, 'propose');
set session_replication_role = origin;

set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a1');

select pg_temp.try('refuse tant qu''une détection n''a pas de décision', $$select public.validate_inspection_state('12000000-0000-0000-0000-000000000001')$$, 'findings_pending');
update inspection_findings set decision = 'confirme' where id = 'f0000000-0000-0000-0000-000000000001';
select pg_temp.try('écarter sans raison est refusé', $$update inspection_findings set decision = 'ecarte' where id = 'f0000000-0000-0000-0000-000000000002'$$, 'finding_reason_required');
update inspection_findings set decision = 'ecarte', decision_reason = 'reflet' where id = 'f0000000-0000-0000-0000-000000000002';
select pg_temp.try('sans gros plan, la validation est refusée', $$select public.validate_inspection_state('12000000-0000-0000-0000-000000000001')$$, 'closeup_required');
insert into inspection_photos (id, inspection_id, agency_id, angle, url, kind, seq, sha256) values
  ('13000000-0000-0000-0000-0000000000c1', '12000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'autre', 'a/b/' || repeat('c', 64) || '.jpg', 'closeup', 1, repeat('c', 64)),
  ('13000000-0000-0000-0000-0000000000c2', '12000000-0000-0000-0000-000000000002', 'aaaaaaaa-0000-0000-0000-000000000001', 'autre', 'a/b/' || repeat('d', 64) || '.jpg', 'closeup', 1, repeat('d', 64)),
  ('13000000-0000-0000-0000-0000000000c3', '12000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'avant', 'a/b/' || repeat('e', 64) || '.jpg', 'face', 1, repeat('e', 64));
select pg_temp.try('un gros plan d''une AUTRE inspection est refusé', $$select public.attach_closeup('f0000000-0000-0000-0000-000000000001', '13000000-0000-0000-0000-0000000000c2')$$, 'closeup_invalid');
select pg_temp.try('une photo qui n''est pas un gros plan est refusée', $$select public.attach_closeup('f0000000-0000-0000-0000-000000000001', '13000000-0000-0000-0000-0000000000c3')$$, 'closeup_invalid');
select pg_temp.try('le gros plan se rattache à sa détection', $$select public.attach_closeup('f0000000-0000-0000-0000-000000000001', '13000000-0000-0000-0000-0000000000c1')$$);
select pg_temp.ck('le gros plan est lié', (select closeup_photo_id = '13000000-0000-0000-0000-0000000000c1' from inspection_findings where id = 'f0000000-0000-0000-0000-000000000001'));
select pg_temp.ck('départ : un dommage créé (le rejeté ne l''est pas)', public.validate_inspection_state('12000000-0000-0000-0000-000000000001') = 1);
select pg_temp.ck('départ : le dommage est attribué à l''agence, sans location', (select attribution = 'agence' and attributed_rental_id is null from vehicle_damages where zone = 'capot'));
select pg_temp.ck('départ : la détection écartée ne crée rien', not exists (select 1 from vehicle_damages where zone = 'toit'));
select pg_temp.ck('l''inspection passe à « analysée »', (select etat = 'analysee' and finished_at is not null from inspections where id = '12000000-0000-0000-0000-000000000001'));
select pg_temp.ck('rejouer ne crée pas de doublon', public.validate_inspection_state('12000000-0000-0000-0000-000000000001') = 0);

update inspection_findings set decision = 'confirme' where id = 'f0000000-0000-0000-0000-000000000003';
select pg_temp.try('retour : sans gros plan, refusé', $$select public.validate_inspection_state('12000000-0000-0000-0000-000000000002')$$, 'closeup_required');
select public.attach_closeup('f0000000-0000-0000-0000-000000000003', '13000000-0000-0000-0000-0000000000c2');
select pg_temp.ck('retour : un dommage créé', public.validate_inspection_state('12000000-0000-0000-0000-000000000002') = 1);
select pg_temp.ck('retour : attribué à la location', (select attribution = 'location' and attributed_rental_id = 'a1000000-0000-0000-0000-000000000002' from vehicle_damages where zone = 'pare_choc_arriere'));
select pg_temp.ck('le gros plan devient la photo du dommage', (select after_photo_id = '13000000-0000-0000-0000-0000000000c2' from vehicle_damages where zone = 'pare_choc_arriere'));
select pg_temp.ck('la décision est liée au dommage créé', (select vehicle_damage_id is not null from inspection_findings where id = 'f0000000-0000-0000-0000-000000000003'));
select pg_temp.ck('l''action est inscrite au journal', (select count(*) from inspection_audit where action = 'state_validated') = 3);

-- compatibilité : l'ancien envoi de photo (upsert) fonctionne toujours sur les anciennes inspections
reset role;
insert into inspections (id, agency_id, rental_id, vehicle_id, type) values ('11000000-0000-0000-0000-0000000000f1', 'aaaaaaaa-0000-0000-0000-000000000001', 'a1000000-0000-0000-0000-000000000002', 'f1000000-0000-0000-0000-000000000001', 'depart');
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a1');
select pg_temp.try('ancien envoi : 1re photo', $$insert into inspection_photos (inspection_id, agency_id, angle, url) values ('11000000-0000-0000-0000-0000000000f1', 'aaaaaaaa-0000-0000-0000-000000000001', 'avant', 'x/1.jpg') on conflict (inspection_id, angle, seq) do update set url = excluded.url$$);
select pg_temp.try('ancien envoi : reprise du même angle (remplacement)', $$insert into inspection_photos (inspection_id, agency_id, angle, url) values ('11000000-0000-0000-0000-0000000000f1', 'aaaaaaaa-0000-0000-0000-000000000001', 'avant', 'x/2.jpg') on conflict (inspection_id, angle, seq) do update set url = excluded.url$$);
select pg_temp.ck('ancien envoi : une seule ligne, la plus récente', (select count(*) = 1 and max(url) = 'x/2.jpg' from inspection_photos where inspection_id = '11000000-0000-0000-0000-0000000000f1'));

reset role;
select case when ok then 'OK  ' else 'FAIL' end as r, name, case when ok then '' else detail end as detail from res order by n;
