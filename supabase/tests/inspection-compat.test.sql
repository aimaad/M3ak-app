-- Tests SQL : compatibilité avec les ANCIENNES versions de l'app, une fois toutes les migrations appliquées.
-- Un téléphone sans la mise à jour doit continuer à faire ses inspections exactement comme avant.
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
insert into agencies (id, nom, created_by) values ('aaaaaaaa-0000-0000-0000-000000000001', 'Agence A', '00000000-0000-0000-0000-0000000000a1');
insert into agency_members (agency_id, user_id, role, nom_complet) values ('aaaaaaaa-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000a1', 'owner', 'Owner');
insert into customers (id, agency_id, nom_complet, telephone) values ('c1000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'Client Un', '0661000001');
insert into vehicles (id, agency_id, immatriculation, marque, modele, prix_jour) values ('f1000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', '1-A-1', 'Dacia', 'Logan', 300);
insert into rentals (id, agency_id, vehicle_id, customer_id, statut, date_debut_prevue, date_fin_prevue) values
  ('a1000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'f1000000-0000-0000-0000-000000000001', 'c1000000-0000-0000-0000-000000000001', 'confirmee', now() + interval '1 day', now() + interval '3 days');
set session_replication_role = origin;

-- ----- la table des anciennes photos n'a pas bougé (même colonnes, même contrainte d'unicité)
select pg_temp.ck('inspection_photos : mêmes colonnes qu''avant', (select array_agg(column_name::text order by column_name) = array['agency_id', 'angle', 'created_at', 'id', 'inspection_id', 'url'] from information_schema.columns where table_schema = 'public' and table_name = 'inspection_photos'));
select pg_temp.ck('inspection_photos : la contrainte d''unicité (inspection, angle) est toujours là', exists (select 1 from pg_constraint where conrelid = 'public.inspection_photos'::regclass and contype = 'u' and conkey = (select array_agg(attnum order by attnum) from pg_attribute where attrelid = 'public.inspection_photos'::regclass and attname in ('inspection_id', 'angle'))));
select pg_temp.ck('inspection_photos : aucun déclencheur de comportement ajouté (seul le contrôle « même agence que l''inspection » de la migration 0104 y est)', (select count(*) from pg_trigger where tgrelid = 'public.inspection_photos'::regclass and not tgisinternal and tgname not like 'zzz\_agency\_match\_%') = 0);

set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a1');

-- ----- le parcours d'une ANCIENNE version de l'app, tel qu'elle l'écrit (sans aucune colonne nouvelle)
select pg_temp.try('ancienne app : créer une inspection de départ', $$insert into inspections (id, agency_id, rental_id, vehicle_id, type, employee_id) values ('11000000-0000-0000-0000-0000000000f1', 'aaaaaaaa-0000-0000-0000-000000000001', 'a1000000-0000-0000-0000-000000000001', 'f1000000-0000-0000-0000-000000000001', 'depart', '00000000-0000-0000-0000-0000000000a1')$$);
select pg_temp.ck('ancienne app : l''inspection est une version 1, sans verrou ni journal v2', (select version = 1 and etat is null from inspections where id = '11000000-0000-0000-0000-0000000000f1') and not exists (select 1 from inspection_audit where inspection_id = '11000000-0000-0000-0000-0000000000f1'));
select pg_temp.try('ancienne app : envoi d''une photo (upsert sur inspection_id, angle)', $$insert into inspection_photos (inspection_id, agency_id, angle, url) values ('11000000-0000-0000-0000-0000000000f1', 'aaaaaaaa-0000-0000-0000-000000000001', 'avant', 'x/1.jpg') on conflict (inspection_id, angle) do update set url = excluded.url$$);
select pg_temp.try('ancienne app : reprise de la même photo (remplacement comme avant)', $$insert into inspection_photos (inspection_id, agency_id, angle, url) values ('11000000-0000-0000-0000-0000000000f1', 'aaaaaaaa-0000-0000-0000-000000000001', 'avant', 'x/2.jpg') on conflict (inspection_id, angle) do update set url = excluded.url$$);
select pg_temp.ck('ancienne app : une seule ligne, la plus récente', (select count(*) = 1 and max(url) = 'x/2.jpg' from inspection_photos where inspection_id = '11000000-0000-0000-0000-0000000000f1'));
select pg_temp.try('ancienne app : supprimer une photo reste possible', $$delete from inspection_photos where inspection_id = '11000000-0000-0000-0000-0000000000f1' and angle = 'avant'$$);
select pg_temp.try('ancienne app : ajouter un dommage à la main', $$insert into damages (inspection_id, agency_id, zone, type, gravite) values ('11000000-0000-0000-0000-0000000000f1', 'aaaaaaaa-0000-0000-0000-000000000001', 'capot', 'rayure', 'leger')$$);
select pg_temp.try('ancienne app : terminer l''inspection', $$update inspections set statut = 'terminee', kilometrage = 1000 where id = '11000000-0000-0000-0000-0000000000f1'$$);
select pg_temp.ck('ancienne app : l''inspection est terminée et relue normalement', (select statut = 'terminee' and kilometrage = 1000 from inspections where id = '11000000-0000-0000-0000-0000000000f1'));
select pg_temp.ck('ancienne app : la recherche par location et type ne trouve qu''une ligne', (select count(*) = 1 from inspections where rental_id = 'a1000000-0000-0000-0000-000000000001' and type = 'depart'));

-- ----- les photos v2 sont dans une AUTRE table : jamais mélangées avec les anciennes
select pg_temp.ck('les nouvelles photos ne sont pas dans inspection_photos', (select count(*) from inspection_photos) = 0 and to_regclass('public.inspection_v2_photos') is not null);

reset role;
select case when ok then 'OK  ' else 'FAIL' end as r, name, case when ok then '' else detail end as detail from res order by n;
