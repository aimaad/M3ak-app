-- « Est-ce la bonne voiture ? » (migration 0115) : plaque lue sur les photos, et confirmation humaine tracée.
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
insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000000a1', 'owner@x.test'), ('00000000-0000-0000-0000-0000000000b1', 'ownerb@x.test');
insert into agencies (id, nom, ville, created_by) values ('aaaaaaaa-0000-0000-0000-000000000001', 'Agence A', 'Casablanca', '00000000-0000-0000-0000-0000000000a1'), ('bbbbbbbb-0000-0000-0000-000000000002', 'Agence B', 'Rabat', '00000000-0000-0000-0000-0000000000b1');
insert into agency_members (agency_id, user_id, role, nom_complet) values
  ('aaaaaaaa-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000a1', 'owner', 'Karim Alaoui'),
  ('bbbbbbbb-0000-0000-0000-000000000002', '00000000-0000-0000-0000-0000000000b1', 'owner', 'Owner B');
insert into customers (id, agency_id, nom_complet) values ('c1000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'Client Un');
insert into vehicles (id, agency_id, immatriculation, marque, modele, prix_jour, categorie) values ('f1000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', '8921 | ب | 14', 'Dacia', 'Logan', 300, 'economique');
insert into rentals (id, agency_id, vehicle_id, customer_id, statut, date_debut_prevue, date_fin_prevue)
  values ('a1000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'f1000000-0000-0000-0000-000000000001', 'c1000000-0000-0000-0000-000000000001', 'en_cours', now() - interval '1 day', now() + interval '3 days');
insert into inspections (id, agency_id, rental_id, vehicle_id, type, version, etat, statut) values
  ('12000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'a1000000-0000-0000-0000-000000000001', 'f1000000-0000-0000-0000-000000000001', 'depart', 2, 'brouillon', 'en_cours'),
  ('12000000-0000-0000-0000-000000000002', 'aaaaaaaa-0000-0000-0000-000000000001', 'a1000000-0000-0000-0000-000000000001', 'f1000000-0000-0000-0000-000000000001', 'retour', 2, 'signee', 'terminee');
insert into inspection_v2_photos (id, inspection_id, agency_id, angle, kind, seq, url, sha256)
  values ('b0000000-0000-0000-0000-000000000001', '12000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'avant', 'face', 1, 'aaaaaaaa-0000-0000-0000-000000000001/x/1.jpg', md5('1') || md5('2'));
set session_replication_role = origin;

-- colonnes posées par le serveur
update inspection_v2_photos set plate_read = '1234 | د | 6', plate_check = 'mismatch' where id = 'b0000000-0000-0000-0000-000000000001';
select pg_temp.ck('la plaque lue et son verdict sont enregistrés sur la photo', (select plate_read = '1234 | د | 6' and plate_check = 'mismatch' from inspection_v2_photos where id = 'b0000000-0000-0000-0000-000000000001'));
select pg_temp.try('verdict inconnu refusé', $$update inspection_v2_photos set plate_check = 'peut-etre' where id = 'b0000000-0000-0000-0000-000000000001'$$, 'plate_check_check');
select pg_temp.ck('par défaut : pas de confirmation de plaque', (select not plate_override from inspections where id = '12000000-0000-0000-0000-000000000001'));

-- confirmation humaine
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a1');
select pg_temp.try('un membre de l''agence confirme que c''est la bonne voiture', $$select public.confirm_plate_override('12000000-0000-0000-0000-000000000001')$$);
select pg_temp.ck('la confirmation est enregistrée', (select plate_override from inspections where id = '12000000-0000-0000-0000-000000000001'));
reset role;
select pg_temp.ck('la confirmation est inscrite au journal d''activité', exists (select 1 from agency_audit_log where action = 'inspection_plate_override' and agency_id = 'aaaaaaaa-0000-0000-0000-000000000001'));
set role authenticated;
select pg_temp.try('inspection déjà signée : confirmation refusée', $$select public.confirm_plate_override('12000000-0000-0000-0000-000000000002')$$, 'invalid_state');
select pg_temp.as_user('00000000-0000-0000-0000-0000000000b1');
select pg_temp.try('isolation : une autre agence ne peut pas confirmer', $$select public.confirm_plate_override('12000000-0000-0000-0000-000000000001')$$, 'not_allowed');
select pg_temp.try('inspection inconnue : refusée', $$select public.confirm_plate_override('99999999-0000-0000-0000-000000000009')$$, 'not_allowed');
reset role;
select pg_temp.ck('une autre agence n''a rien modifié', (select count(*) = 1 from inspections where plate_override));

select case when ok then 'OK  ' else 'FAIL' end as r, name, case when ok then '' else detail end as detail from res order by n;
