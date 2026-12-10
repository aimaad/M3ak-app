-- Tests SQL : état de la voiture après un retour (migration 0125).
-- Inspection de retour faite avant la clôture → « disponible » ; sinon « à inspecter » ; libérée si l'inspection est faite après coup.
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
create function pg_temp.status(v text) returns text language sql as $$ select statut::text from public.vehicles where id = v::uuid $$;
create function pg_temp.complete(r text, c text) returns void language plpgsql as $$
begin
  perform public.complete_rental_with_contract(p_rental_id => r::uuid, p_contract_id => c::uuid, p_km_retour => 1800, p_carburant_retour => 50, p_etat_retour => 'bon', p_accessoires_retour => '[]'::jsonb, p_observations_retour => null, p_retard_minutes => 0, p_frais_retard_propose => 0, p_frais_carburant_propose => 0, p_frais_justification => null, p_appliquer_frais => false);
end $$;
grant execute on function pg_temp.as_user(text), pg_temp.try(text, text, text), pg_temp.ck(text, boolean), pg_temp.status(text), pg_temp.complete(text, text) to authenticated;

set session_replication_role = replica;
insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000000a1', 'own@x.test');
insert into agencies (id, nom, created_by) values ('aaaaaaaa-0000-0000-0000-000000000001', 'Agence A', '00000000-0000-0000-0000-0000000000a1');
insert into agency_members (agency_id, user_id, role, nom_complet) values ('aaaaaaaa-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000a1', 'owner', 'Propriétaire');
insert into agency_departure_policies (agency_id, inspection_depart_mode, inspection_retour_mode, employees_can_collect) values ('aaaaaaaa-0000-0000-0000-000000000001', 'facultative', 'facultative', true);
insert into customers (id, agency_id, nom_complet, telephone) values ('c1000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'Client Un', '0661000001');
insert into vehicles (id, agency_id, immatriculation, marque, modele, prix_jour, statut) values
  ('f1000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', '1-A-1', 'Dacia', 'Logan', 300, 'en_location'),
  ('f2000000-0000-0000-0000-000000000002', 'aaaaaaaa-0000-0000-0000-000000000001', '2-A-2', 'Renault', 'Clio', 300, 'en_location'),
  ('f3000000-0000-0000-0000-000000000003', 'aaaaaaaa-0000-0000-0000-000000000001', '3-A-3', 'Kia', 'Rio', 300, 'en_location'),
  ('f4000000-0000-0000-0000-000000000004', 'aaaaaaaa-0000-0000-0000-000000000001', '4-A-4', 'Fiat', 'Tipo', 300, 'maintenance');
insert into rentals (id, agency_id, vehicle_id, customer_id, statut, date_debut_prevue, date_fin_prevue) values
  ('a1000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'f1000000-0000-0000-0000-000000000001', 'c1000000-0000-0000-0000-000000000001', 'en_cours', now() - interval '3 days', now() + interval '1 day'),
  ('a2000000-0000-0000-0000-000000000002', 'aaaaaaaa-0000-0000-0000-000000000001', 'f2000000-0000-0000-0000-000000000002', 'c1000000-0000-0000-0000-000000000001', 'en_cours', now() - interval '3 days', now() + interval '1 day'),
  ('a3000000-0000-0000-0000-000000000003', 'aaaaaaaa-0000-0000-0000-000000000001', 'f3000000-0000-0000-0000-000000000003', 'c1000000-0000-0000-0000-000000000001', 'en_cours', now() - interval '3 days', now() + interval '1 day'),
  ('a4000000-0000-0000-0000-000000000004', 'aaaaaaaa-0000-0000-0000-000000000001', 'f4000000-0000-0000-0000-000000000004', 'c1000000-0000-0000-0000-000000000001', 'en_cours', now() - interval '3 days', now() + interval '1 day');
insert into contracts (id, agency_id, rental_id, statut, customer_nom, vehicle_immatriculation, vehicle_marque, vehicle_modele, date_debut_prevue, date_fin_prevue)
  select ('c' || n || '000000-0000-0000-0000-00000000000' || n)::uuid, 'aaaaaaaa-0000-0000-0000-000000000001', ('a' || n || '000000-0000-0000-0000-00000000000' || n)::uuid, 'en_cours', 'Client Un', n || '-A-' || n, 'M', 'X', now() - interval '3 days', now() + interval '1 day'
  from generate_series(1, 4) as n;
-- Location 1 : inspection de retour v2 FAITE. Location 3 : inspection de retour PASSÉE (skipped). Locations 2 et 4 : aucune inspection de retour.
insert into inspections (id, agency_id, rental_id, vehicle_id, type, version, etat, statut, skipped) values
  ('11000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'a1000000-0000-0000-0000-000000000001', 'f1000000-0000-0000-0000-000000000001', 'retour', 2, 'analysee', 'terminee', false),
  ('13000000-0000-0000-0000-000000000003', 'aaaaaaaa-0000-0000-0000-000000000001', 'a3000000-0000-0000-0000-000000000003', 'f3000000-0000-0000-0000-000000000003', 'retour', 2, 'brouillon', 'terminee', true);
set session_replication_role = origin;

set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a1');

select pg_temp.try('clôture de la location 1 (inspection de retour faite)', $$select pg_temp.complete('a1000000-0000-0000-0000-000000000001', 'c1000000-0000-0000-0000-000000000001')$$);
select pg_temp.ck('inspection faite avant la clôture → la voiture est DISPONIBLE (plus « à inspecter »)', pg_temp.status('f1000000-0000-0000-0000-000000000001') = 'disponible');

select pg_temp.try('clôture de la location 2 (aucune inspection de retour)', $$select pg_temp.complete('a2000000-0000-0000-0000-000000000002', 'c2000000-0000-0000-0000-000000000002')$$);
select pg_temp.ck('aucune inspection de retour → la voiture est « à inspecter »', pg_temp.status('f2000000-0000-0000-0000-000000000002') = 'a_inspecter');

select pg_temp.try('clôture de la location 3 (inspection de retour PASSÉE)', $$select pg_temp.complete('a3000000-0000-0000-0000-000000000003', 'c3000000-0000-0000-0000-000000000003')$$);
select pg_temp.ck('inspection passée → la voiture reste « à inspecter »', pg_temp.status('f3000000-0000-0000-0000-000000000003') = 'a_inspecter');

select pg_temp.try('clôture de la location 4 (voiture en maintenance)', $$select pg_temp.complete('a4000000-0000-0000-0000-000000000004', 'c4000000-0000-0000-0000-000000000004')$$);
select pg_temp.ck('une voiture en maintenance n''est jamais changée', pg_temp.status('f4000000-0000-0000-0000-000000000004') = 'maintenance');
reset role;

-- Inspection faite APRÈS la clôture (depuis Flotte) : la voiture est libérée.
insert into inspections (id, agency_id, rental_id, vehicle_id, type, version, etat, statut, skipped) values
  ('12000000-0000-0000-0000-000000000002', 'aaaaaaaa-0000-0000-0000-000000000001', 'a2000000-0000-0000-0000-000000000002', 'f2000000-0000-0000-0000-000000000002', 'retour', 2, 'brouillon', 'en_cours', false);
select pg_temp.ck('inspection en cours (brouillon) : la voiture reste « à inspecter »', pg_temp.status('f2000000-0000-0000-0000-000000000002') = 'a_inspecter');
update inspections set etat = 'analysee', statut = 'terminee' where id = '12000000-0000-0000-0000-000000000002';
select pg_temp.ck('inspection de retour terminée après coup → la voiture est libérée (« disponible »)', pg_temp.status('f2000000-0000-0000-0000-000000000002') = 'disponible');

-- Une inspection passée n'est pas une inspection faite.
update inspections set skipped = false, etat = 'analysee' where id = '13000000-0000-0000-0000-000000000003';
select pg_temp.ck('la voiture dont l''inspection est faite après coup est libérée aussi', pg_temp.status('f3000000-0000-0000-0000-000000000003') = 'disponible');

-- Une inspection d'une ANCIENNE location ne libère pas la voiture : seule la dernière location terminée compte.
update vehicles set statut = 'a_inspecter' where id = 'f1000000-0000-0000-0000-000000000001';
insert into rentals (id, agency_id, vehicle_id, customer_id, statut, date_debut_prevue, date_fin_prevue, date_retour_reel) values
  ('a5000000-0000-0000-0000-000000000005', 'aaaaaaaa-0000-0000-0000-000000000001', 'f1000000-0000-0000-0000-000000000001', 'c1000000-0000-0000-0000-000000000001', 'terminee', now() - interval '1 day', now(), now());
update inspections set statut = 'validee' where id = '11000000-0000-0000-0000-000000000001';
select pg_temp.ck('l''inspection d''une ancienne location ne libère pas la voiture (la dernière location n''a pas d''inspection)', pg_temp.status('f1000000-0000-0000-0000-000000000001') = 'a_inspecter');

select case when ok then 'OK  ' else 'FAIL' end as r, name, case when ok then '' else detail end as detail from res order by n;
