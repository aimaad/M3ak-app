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
insert into inspection_v2_photos (id, inspection_id, agency_id, angle, url, kind, seq, sha256) values
  ('13000000-0000-0000-0000-0000000000c1', '12000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'autre', 'a/b/' || repeat('c', 64) || '.jpg', 'closeup', 1, repeat('c', 64)),
  ('13000000-0000-0000-0000-0000000000c2', '12000000-0000-0000-0000-000000000002', 'aaaaaaaa-0000-0000-0000-000000000001', 'autre', 'a/b/' || repeat('d', 64) || '.jpg', 'closeup', 1, repeat('d', 64)),
  ('13000000-0000-0000-0000-0000000000c3', '12000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'avant', 'a/b/' || repeat('e', 64) || '.jpg', 'face', 1, repeat('e', 64));
select pg_temp.try('un gros plan d''une AUTRE inspection est refusé', $$select public.attach_closeup('f0000000-0000-0000-0000-000000000001', '13000000-0000-0000-0000-0000000000c2')$$, 'closeup_invalid');
select pg_temp.try('une photo qui n''est pas un gros plan est refusée', $$select public.attach_closeup('f0000000-0000-0000-0000-000000000001', '13000000-0000-0000-0000-0000000000c3')$$, 'closeup_invalid');
select pg_temp.try('le gros plan se rattache à sa détection', $$select public.attach_closeup('f0000000-0000-0000-0000-000000000001', '13000000-0000-0000-0000-0000000000c1')$$);
select pg_temp.ck('le gros plan est lié', (select closeup_photo_id = '13000000-0000-0000-0000-0000000000c1' from inspection_findings where id = 'f0000000-0000-0000-0000-000000000001'));
select pg_temp.ck('départ : un dommage créé (le rejeté ne l''est pas)', public.validate_inspection_state('12000000-0000-0000-0000-000000000001') = 1);
-- Règle d'attribution (migration 0110) : le retour de la location précédente n'a pas été validé → on ne sait pas qui est responsable : « incertaine », location précédente candidate.
select pg_temp.ck('départ : retour précédent non validé → attribution incertaine (location précédente candidate)', (select attribution = 'incertaine' and attributed_rental_id = 'a1000000-0000-0000-0000-000000000002' from vehicle_damages where zone = 'capot'));
select pg_temp.ck('départ : la détection écartée ne crée rien', not exists (select 1 from vehicle_damages where zone = 'toit'));
select pg_temp.ck('l''inspection passe à « analysée »', (select etat = 'analysee' and finished_at is not null from inspections where id = '12000000-0000-0000-0000-000000000001'));
select pg_temp.ck('rejouer ne crée pas de doublon', public.validate_inspection_state('12000000-0000-0000-0000-000000000001') = 0);

update inspection_findings set decision = 'confirme' where id = 'f0000000-0000-0000-0000-000000000003';
select pg_temp.try('retour : sans gros plan, refusé', $$select public.validate_inspection_state('12000000-0000-0000-0000-000000000002')$$, 'closeup_required');
select public.attach_closeup('f0000000-0000-0000-0000-000000000003', '13000000-0000-0000-0000-0000000000c2');
select pg_temp.ck('retour : un dommage créé', public.validate_inspection_state('12000000-0000-0000-0000-000000000002') = 1);
-- Cette location n'a aucune inspection de départ : on ne peut pas dire que le dommage est apparu pendant la location.
select pg_temp.ck('retour sans inspection de départ : attribution incertaine (location candidate)', (select attribution = 'incertaine' and attributed_rental_id = 'a1000000-0000-0000-0000-000000000002' from vehicle_damages where zone = 'pare_choc_arriere'));
select pg_temp.ck('le gros plan devient la photo du dommage', (select after_photo_id = '13000000-0000-0000-0000-0000000000c2' from vehicle_damages where zone = 'pare_choc_arriere'));
select pg_temp.ck('la décision est liée au dommage créé', (select vehicle_damage_id is not null from inspection_findings where id = 'f0000000-0000-0000-0000-000000000003'));
select pg_temp.ck('l''action est inscrite au journal', (select count(*) from inspection_audit where action = 'state_validated') = 3);


-- ----- inspection de RÉFÉRENCE (sans location) et dommages ajoutés à la main
select pg_temp.try('une inspection de retour sans location est refusée', $$insert into inspections (agency_id, rental_id, vehicle_id, type, version) values ('aaaaaaaa-0000-0000-0000-000000000001', null, 'f1000000-0000-0000-0000-000000000001', 'retour', 2)$$, 'inspections_rental_required');
select pg_temp.try('une inspection de référence sans location est acceptée', $$insert into inspections (id, agency_id, rental_id, vehicle_id, type, version) values ('12000000-0000-0000-0000-000000000003', 'aaaaaaaa-0000-0000-0000-000000000001', null, 'f1000000-0000-0000-0000-000000000001', 'reference', 2)$$);
select pg_temp.try('dommage manuel : zone inconnue refusée', $$select public.add_manual_finding('12000000-0000-0000-0000-000000000003', 'moteur', 'rayure', 'leger')$$, 'zone_invalid');
select pg_temp.try('dommage manuel : type inconnu refusé', $$select public.add_manual_finding('12000000-0000-0000-0000-000000000003', 'capot', 'explosion', 'leger')$$, 'type_invalid');
select pg_temp.try('dommage manuel : gravité inconnue refusée', $$select public.add_manual_finding('12000000-0000-0000-0000-000000000003', 'capot', 'rayure', 'enorme')$$, 'gravite_invalid');
select pg_temp.as_user('00000000-0000-0000-0000-0000000000b2');
select pg_temp.try('dommage manuel : refusé à quelqu''un d''une autre entreprise', $$select public.add_manual_finding('12000000-0000-0000-0000-000000000003', 'capot', 'rayure', 'leger')$$, 'forbidden');
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a1');
create temp table mf (id uuid);
grant all on mf to authenticated;
insert into mf select public.add_manual_finding('12000000-0000-0000-0000-000000000003', 'portiere_avant_gauche', 'bosse', 'modere');
select pg_temp.ck('dommage manuel : marqué « manuel », confirmé par la personne, sans IA', (select manual and decision = 'confirme' and confidence = 1 and decided_by = '00000000-0000-0000-0000-0000000000a1' and decided_at is not null and photo_id is null from inspection_findings where id = (select id from mf)));
select pg_temp.ck('dommage manuel : inscrit au journal', (select count(*) = 1 from inspection_audit where action = 'manual_damage_added' and inspection_id = '12000000-0000-0000-0000-000000000003'));
select pg_temp.try('dommage manuel : le gros plan reste obligatoire', $$select public.validate_inspection_state('12000000-0000-0000-0000-000000000003')$$, 'closeup_required');
insert into inspection_v2_photos (id, inspection_id, agency_id, angle, url, kind, seq, sha256) values
  ('13000000-0000-0000-0000-0000000000c4', '12000000-0000-0000-0000-000000000003', 'aaaaaaaa-0000-0000-0000-000000000001', 'autre', 'a/b/' || repeat('f', 64) || '.jpg', 'closeup', 1, repeat('f', 64));
select public.attach_closeup((select id from mf), '13000000-0000-0000-0000-0000000000c4');
select pg_temp.ck('référence : la validation crée le dommage', public.validate_inspection_state('12000000-0000-0000-0000-000000000003') = 1);
select pg_temp.ck('dommage manuel : source « manuel » dans la carte, rattaché à l''agence, sans location', (select source = 'manuel' and attribution = 'agence' and attributed_rental_id is null and after_photo_id = '13000000-0000-0000-0000-0000000000c4' from vehicle_damages where zone = 'portiere_avant_gauche'));
select pg_temp.ck('un dommage proposé par l''IA garde la source « inspection »', (select source = 'inspection' from vehicle_damages where zone = 'capot'));

reset role;
select case when ok then 'OK  ' else 'FAIL' end as r, name, case when ok then '' else detail end as detail from res order by n;
