-- Parties de l'inspection choisies par le propriétaire (migration 0117) : carrosserie / roues / intérieur.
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
insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000000a1', 'owner@x.test'), ('00000000-0000-0000-0000-0000000000a3', 'emp@x.test');
insert into agencies (id, nom, ville, created_by) values ('aaaaaaaa-0000-0000-0000-000000000001', 'Agence A', 'Casablanca', '00000000-0000-0000-0000-0000000000a1');
insert into agency_members (agency_id, user_id, role, nom_complet) values
  ('aaaaaaaa-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000a1', 'owner', 'Karim Alaoui'),
  ('aaaaaaaa-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000a3', 'employee', 'Employé');
insert into customers (id, agency_id, nom_complet) values ('c1000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'Client Un');
insert into vehicles (id, agency_id, immatriculation, marque, modele, prix_jour, categorie) values ('f1000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', '1000-A-1', 'Dacia', 'Logan', 300, 'economique');
insert into rentals (id, agency_id, vehicle_id, customer_id, statut, date_debut_prevue, date_fin_prevue)
  values ('a1000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'f1000000-0000-0000-0000-000000000001', 'c1000000-0000-0000-0000-000000000001', 'confirmee', now(), now() + interval '3 days');
-- Inspection de départ analysée, SANS aucune photo de face.
insert into inspections (id, agency_id, rental_id, vehicle_id, type, version, etat, statut)
  values ('12000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'a1000000-0000-0000-0000-000000000001', 'f1000000-0000-0000-0000-000000000001', 'depart', 2, 'analysee', 'terminee');
set session_replication_role = origin;

set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a3');
select pg_temp.ck('par défaut (pas de réglage) : carrosserie et intérieur actifs ; l''étape « roues » n''existe plus (jamais active)', (select (p).inspect_body and not (p).inspect_wheels and (p).inspect_interior from (select public.get_departure_policy('aaaaaaaa-0000-0000-0000-000000000001') as p) q));
select pg_temp.ck('par défaut : les 8 faces sont exigées', public.inspection_gate('a1000000-0000-0000-0000-000000000001', 'depart') = 'inspection_incomplete', coalesce(public.inspection_gate('a1000000-0000-0000-0000-000000000001', 'depart'), 'null'));

select pg_temp.as_user('00000000-0000-0000-0000-0000000000a1');
select pg_temp.try('le propriétaire désactive la carrosserie', $$insert into agency_departure_policies (agency_id, inspect_body) values ('aaaaaaaa-0000-0000-0000-000000000001', false)$$);
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a3');
select pg_temp.ck('carrosserie désactivée : les 8 faces ne sont plus exigées', public.inspection_gate('a1000000-0000-0000-0000-000000000001', 'depart') is null, coalesce(public.inspection_gate('a1000000-0000-0000-0000-000000000001', 'depart'), 'null'));
select pg_temp.ck('le réglage est lu par les employés', (select not (p).inspect_body and (p).inspect_interior and not (p).inspect_wheels from (select public.get_departure_policy('aaaaaaaa-0000-0000-0000-000000000001') as p) q));
select pg_temp.try('un employé ne peut pas modifier le réglage', $$update agency_departure_policies set inspect_body = true where agency_id = 'aaaaaaaa-0000-0000-0000-000000000001'$$);
select pg_temp.ck('… et le réglage n''a pas changé', (select not inspect_body from agency_departure_policies where agency_id = 'aaaaaaaa-0000-0000-0000-000000000001'));

select pg_temp.as_user('00000000-0000-0000-0000-0000000000a1');
select pg_temp.try('au moins une partie doit rester active', $$update agency_departure_policies set inspect_interior = false where agency_id = 'aaaaaaaa-0000-0000-0000-000000000001'$$, 'one_stage');
select pg_temp.try('les roues seules ne suffisent plus (plus une étape) : refusé', $$update agency_departure_policies set inspect_wheels = true, inspect_interior = false where agency_id = 'aaaaaaaa-0000-0000-0000-000000000001'$$, 'one_stage');
select pg_temp.try('intérieur seul est accepté', $$update agency_departure_policies set inspect_interior = true where agency_id = 'aaaaaaaa-0000-0000-0000-000000000001'$$);
select pg_temp.try('tout désactivé est refusé', $$update agency_departure_policies set inspect_interior = false where agency_id = 'aaaaaaaa-0000-0000-0000-000000000001'$$, 'one_stage');

select pg_temp.try('carrosserie réactivée', $$update agency_departure_policies set inspect_body = true where agency_id = 'aaaaaaaa-0000-0000-0000-000000000001'$$);
select pg_temp.ck('carrosserie réactivée : les 8 faces sont de nouveau exigées', public.inspection_gate('a1000000-0000-0000-0000-000000000001', 'depart') = 'inspection_incomplete');

reset role;
select case when ok then 'OK  ' else 'FAIL' end as r, name, case when ok then '' else detail end as detail from res order by n;
