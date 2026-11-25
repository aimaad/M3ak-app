-- Tests SQL : inspection v2 — heure serveur, preuves infalsifiables, journal, signature, carte des dommages (migration 0089).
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
-- anciennes inspections (version 1) : un départ et un retour, avec un dommage confirmé au retour
insert into inspections (id, agency_id, rental_id, vehicle_id, type, date_inspection) values
  ('11000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'a1000000-0000-0000-0000-000000000002', 'f1000000-0000-0000-0000-000000000001', 'retour', now() - interval '10 days');
insert into damages (id, inspection_id, agency_id, zone, type, gravite, statut, valide_par, valide_le) values
  ('d1000000-0000-0000-0000-000000000001', '11000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'portiere_arriere_droit', 'rayure', 'grave', 'confirme', '00000000-0000-0000-0000-0000000000a1', now() - interval '10 days'),
  ('d1000000-0000-0000-0000-000000000002', '11000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'capot', 'bosse', 'leger', 'rejete', null, null);
set session_replication_role = origin;

-- ----- amorçage de la carte depuis les anciennes inspections
select pg_temp.ck('amorçage : un dommage confirmé est repris', public.seed_vehicle_damages_from_legacy() = 1);
select pg_temp.ck('amorçage : source « ancienne_inspection », attribué à la location du retour', (select source = 'ancienne_inspection' and attribution = 'location' and attributed_rental_id = 'a1000000-0000-0000-0000-000000000002' from vehicle_damages where zone = 'portiere_arriere_droit'));
select pg_temp.ck('amorçage : un dommage rejeté n''est pas repris', not exists (select 1 from vehicle_damages where zone = 'capot'));
select pg_temp.ck('amorçage : rejouer ne crée aucun doublon', public.seed_vehicle_damages_from_legacy() = 0);

set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a1');

-- ----- inspection v2 : l'heure vient du serveur
insert into inspections (id, agency_id, rental_id, vehicle_id, type, version, device_started_at, latitude, longitude)
values ('12000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'a1000000-0000-0000-0000-000000000001', 'f1000000-0000-0000-0000-000000000001', 'depart', 2, now() - interval '3 hours', 33.9, -6.9);
select pg_temp.ck('l''état démarre à « brouillon »', (select etat from inspections where id = '12000000-0000-0000-0000-000000000001') = 'brouillon');
select pg_temp.ck('l''heure de début est celle du serveur', (select abs(extract(epoch from (started_at - now()))) < 5 from inspections where id = '12000000-0000-0000-0000-000000000001'));
select pg_temp.ck('un écart d''horloge de plus de 10 min est signalé', (select quality ? 'clock_skew_seconds' from inspections where id = '12000000-0000-0000-0000-000000000001'));
select pg_temp.ck('plus de 2 km de l''agence : signalé', (select quality ? 'far_from_agency_m' from inspections where id = '12000000-0000-0000-0000-000000000001'));
select pg_temp.ck('la création est inscrite au journal', (select count(*) from inspection_audit where inspection_id = '12000000-0000-0000-0000-000000000001' and action = 'inspection_created') = 1);

-- ----- photos : empreinte obligatoire, heure serveur, jamais modifiées ni supprimées
select pg_temp.try('une photo sans empreinte est refusée', $$insert into inspection_photos (inspection_id, agency_id, angle, url, kind) values ('12000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'avant', 'x/avant.jpg', 'face')$$, 'photo_sha256_required');
select pg_temp.try('une photo avec empreinte est acceptée', $$insert into inspection_photos (id, inspection_id, agency_id, angle, url, kind, seq, sha256, server_time) values ('13000000-0000-0000-0000-000000000001', '12000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'avant', 'a/b/' || repeat('a', 64) || '.jpg', 'face', 1, repeat('a', 64), now() - interval '5 days')$$);
select pg_temp.ck('l''heure de la photo est celle du serveur (celle envoyée est ignorée)', (select abs(extract(epoch from (server_time - now()))) < 5 from inspection_photos where id = '13000000-0000-0000-0000-000000000001'));
select pg_temp.try('plusieurs photos par face : la 2e est acceptée', $$insert into inspection_photos (inspection_id, agency_id, angle, url, kind, seq, sha256) values ('12000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'avant', 'a/b/' || repeat('b', 64) || '.jpg', 'face', 2, repeat('b', 64))$$);
select pg_temp.try('la même empreinte deux fois dans une inspection est refusée', $$insert into inspection_photos (inspection_id, agency_id, angle, url, kind, seq, sha256) values ('12000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'arriere', 'a/b/c.jpg', 'face', 1, repeat('a', 64))$$, 'inspection_photos_sha256_key');
select pg_temp.try('modifier le fichier d''une photo est refusé', $$update inspection_photos set url = 'autre.jpg' where id = '13000000-0000-0000-0000-000000000001'$$, 'photo_immutable');
select pg_temp.try('modifier l''empreinte est refusé', $$update inspection_photos set sha256 = repeat('c', 64) where id = '13000000-0000-0000-0000-000000000001'$$, 'photo_immutable');
select pg_temp.try('supprimer une photo est refusé', $$delete from inspection_photos where id = '13000000-0000-0000-0000-000000000001'$$, 'photo_immutable');
select pg_temp.try('la validation par le serveur peut s''enregistrer', $$update inspection_photos set validation = 'valide', sharpness = 0.9, detected_face = 'avant' where id = '13000000-0000-0000-0000-000000000001'$$);

-- ----- détections de l'IA
reset role;
insert into inspection_findings (id, inspection_id, agency_id, zone, type, confidence) values ('14000000-0000-0000-0000-000000000001', '12000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'capot', 'rayure', 0.9);
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a1');
select pg_temp.try('écarter une détection sans raison est refusé', $$update inspection_findings set decision = 'ecarte' where id = '14000000-0000-0000-0000-000000000001'$$, 'finding_reason_required');
select pg_temp.try('écarter avec une raison est accepté', $$update inspection_findings set decision = 'ecarte', decision_reason = 'reflet' where id = '14000000-0000-0000-0000-000000000001'$$);
select pg_temp.ck('l''auteur et l''heure de la décision sont posés par le serveur', (select decided_by = '00000000-0000-0000-0000-0000000000a1' and decided_at is not null from inspection_findings where id = '14000000-0000-0000-0000-000000000001'));
select pg_temp.try('modifier la détection elle-même est refusé', $$update inspection_findings set zone = 'toit' where id = '14000000-0000-0000-0000-000000000001'$$, 'finding_immutable');

-- ----- journal : jamais modifié, jamais supprimé, jamais écrit à la main
select pg_temp.try('modifier le journal est refusé', $$update inspection_audit set action = 'x'$$, 'permission denied');
select pg_temp.try('supprimer du journal est refusé', $$delete from inspection_audit$$, 'permission denied');
select pg_temp.try('écrire dans le journal à la main est refusé', $$insert into inspection_audit (agency_id, inspection_id, action) values ('aaaaaaaa-0000-0000-0000-000000000001', '12000000-0000-0000-0000-000000000001', 'faux')$$, 'permission denied');
reset role;
select pg_temp.try('même avec tous les droits, modifier le journal est refusé', $$update inspection_audit set action = 'x'$$, 'inspection_audit_immutable');
select pg_temp.try('même avec tous les droits, supprimer du journal est refusé', $$delete from inspection_audit$$, 'inspection_audit_immutable');
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a1');
select pg_temp.ck('le journal n''a rien perdu', (select count(*) from inspection_audit where inspection_id = '12000000-0000-0000-0000-000000000001') >= 1);

-- ----- analyse, signature = verrou
update inspections set etat = 'analysee', model_name = 'test', prompt_version = 'v1' where id = '12000000-0000-0000-0000-000000000001';
select pg_temp.ck('l''analyse pose l''heure de fin (serveur)', (select finished_at is not null from inspections where id = '12000000-0000-0000-0000-000000000001'));
select pg_temp.ck('le modèle et la version du prompt sont enregistrés', (select model_name = 'test' and prompt_version = 'v1' from inspections where id = '12000000-0000-0000-0000-000000000001'));
update inspections set etat = 'signee', signature_path = 'sig.png', signature_sha256 = repeat('d', 64) where id = '12000000-0000-0000-0000-000000000001';
select pg_temp.ck('la signature pose l''heure de signature', (select signed_at is not null from inspections where id = '12000000-0000-0000-0000-000000000001'));
select pg_temp.try('une inspection signée ne se modifie plus', $$update inspections set kilometrage = 1 where id = '12000000-0000-0000-0000-000000000001'$$, 'inspection_signed_immutable');
select pg_temp.try('une photo ne peut plus être ajoutée à une inspection signée', $$insert into inspection_photos (inspection_id, agency_id, angle, url, kind, seq, sha256) values ('12000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'arriere', 'z.jpg', 'face', 1, repeat('e', 64))$$, 'inspection_signed_immutable');

-- ----- bucket des preuves : ajout seulement
reset role;
select pg_temp.ck('bucket des preuves : seules les règles lecture et ajout existent', (select count(*) = 2 and bool_and(cmd in ('SELECT', 'INSERT')) from pg_policies where tablename = 'objects' and policyname like 'inspection_evidence%'));
insert into storage.objects (bucket_id, name) values ('inspection-evidence', 'aaaaaaaa-0000-0000-0000-000000000001/12000000-0000-0000-0000-000000000001/' || repeat('a', 64) || '.jpg');
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a1');
create temp table upd (n int);
grant all on upd to authenticated;
with u as (update storage.objects set name = name || 'x' where bucket_id = 'inspection-evidence' returning 1) insert into upd select count(*) from u;
with d as (delete from storage.objects where bucket_id = 'inspection-evidence' returning 1) insert into upd select count(*) from d;
select pg_temp.ck('bucket des preuves : modifier un fichier ne touche rien, même pour le propriétaire', (select n = 0 from upd limit 1));
select pg_temp.ck('bucket des preuves : supprimer un fichier ne touche rien, même pour le propriétaire', (select n = 0 from upd offset 1 limit 1));

reset role;
select case when ok then 'OK  ' else 'FAIL' end as r, name, case when ok then '' else detail end as detail from res order by n;
