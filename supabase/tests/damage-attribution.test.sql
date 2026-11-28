-- Règle d'attribution des dommages (migration 0110) : à qui revient un dommage, jamais deviné. Cas de bout en bout par validate_inspection_state.
--  1. absent au retour de N-1, présent au départ de N → agence
--  2. retour de N-1 non inspecté (sauté ou absent), dommage vu au départ de N → incertaine (N-1 candidate), jamais « agence » seule
--  3. absent au départ de N, présent au retour de N → client de N
--  4. départ de N sauté ou absent → incertaine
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
insert into customers (id, agency_id, nom_complet) values ('c1000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'Client Un'), ('c1000000-0000-0000-0000-000000000002', 'aaaaaaaa-0000-0000-0000-000000000001', 'Client Deux');
insert into vehicles (id, agency_id, immatriculation, marque, modele, prix_jour, categorie)
  select ('f1000000-0000-0000-0000-00000000000' || n::text)::uuid, 'aaaaaaaa-0000-0000-0000-000000000001', n::text || '000-A-1', 'Dacia', 'Logan ' || n::text, 300, 'economique' from generate_series(1, 7) n;

-- Voitures 1 à 3 : N-1 terminée puis N (départ). Voiture 4 : N seule avec départ valide puis retour. Voitures 5 et 6 : N avec départ sauté / absent puis retour. Voiture 7 : première location.
-- rentals : N-1 = x1, N = x2 (x = numéro de voiture)
insert into rentals (id, agency_id, vehicle_id, customer_id, statut, date_debut_prevue, date_fin_prevue, date_retour_reel)
  select ('a' || n::text || '000000-0000-0000-0000-000000000001')::uuid, 'aaaaaaaa-0000-0000-0000-000000000001', ('f1000000-0000-0000-0000-00000000000' || n::text)::uuid, 'c1000000-0000-0000-0000-000000000001', 'terminee',
         now() - interval '30 days', now() - interval '25 days', now() - interval '25 days' from generate_series(1, 3) n;
insert into rentals (id, agency_id, vehicle_id, customer_id, statut, date_debut_prevue, date_fin_prevue)
  select ('a' || n::text || '000000-0000-0000-0000-000000000002')::uuid, 'aaaaaaaa-0000-0000-0000-000000000001', ('f1000000-0000-0000-0000-00000000000' || n::text)::uuid, 'c1000000-0000-0000-0000-000000000002', 'en_cours',
         now() - interval '10 days', now() + interval '2 days' from generate_series(1, 7) n;
-- Retours de N-1 : voiture 1 inspecté et terminé ; voiture 2 SAUTÉ ; voiture 3 AUCUNE inspection.
insert into inspections (id, agency_id, rental_id, vehicle_id, type, version, etat, statut, date_inspection, skipped) values
  ('12000000-0000-0000-0000-000000000011', 'aaaaaaaa-0000-0000-0000-000000000001', 'a1000000-0000-0000-0000-000000000001', 'f1000000-0000-0000-0000-000000000001', 'retour', 2, 'analysee', 'terminee', now() - interval '25 days', false),
  ('12000000-0000-0000-0000-000000000021', 'aaaaaaaa-0000-0000-0000-000000000001', 'a2000000-0000-0000-0000-000000000001', 'f1000000-0000-0000-0000-000000000002', 'retour', 2, 'analysee', 'terminee', now() - interval '25 days', true);
-- Départs de N (brouillon, avec un constat à valider) : voitures 1, 2, 3, 7 ; voiture 4 valide (déjà terminé) ; voiture 5 sauté ; voiture 6 absent.
insert into inspections (id, agency_id, rental_id, vehicle_id, type, version, etat, statut, date_inspection, skipped)
  select ('12000000-0000-0000-0000-0000000000' || n::text || '2')::uuid, 'aaaaaaaa-0000-0000-0000-000000000001', ('a' || n::text || '000000-0000-0000-0000-000000000002')::uuid, ('f1000000-0000-0000-0000-00000000000' || n::text)::uuid, 'depart', 2,
         case when n in (4, 5) then 'analysee' else 'brouillon' end, (case when n in (4, 5) then 'terminee' else 'en_cours' end)::inspection_status, now() - interval '10 days', n = 5
    from generate_series(1, 7) n where n <> 6;
-- Retours de N (brouillon avec constat) : voitures 4, 5, 6.
insert into inspections (id, agency_id, rental_id, vehicle_id, type, version, etat, statut, date_inspection, skipped)
  select ('12000000-0000-0000-0000-0000000000' || n::text || '3')::uuid, 'aaaaaaaa-0000-0000-0000-000000000001', ('a' || n::text || '000000-0000-0000-0000-000000000002')::uuid, ('f1000000-0000-0000-0000-00000000000' || n::text)::uuid, 'retour', 2, 'brouillon', 'en_cours', now() - interval '1 hour', false
    from generate_series(4, 6) n;
-- Un constat confirmé (avec photo de détail) par inspection à valider.
insert into inspection_v2_photos (id, inspection_id, agency_id, angle, kind, seq, url, sha256)
  select ('b0000000-0000-0000-0000-0000000000' || n::text || k::text)::uuid, i.id, 'aaaaaaaa-0000-0000-0000-000000000001', 'avant', 'closeup', 1, 'aaaaaaaa-0000-0000-0000-000000000001/x/' || n::text || k::text || '.jpg', md5(n::text || k::text) || md5(k::text || n::text)
    from (values (1, 2), (2, 2), (3, 2), (7, 2), (4, 3), (5, 3), (6, 3)) as v(n, k)
    join inspections i on i.id = ('12000000-0000-0000-0000-0000000000' || v.n::text || v.k::text)::uuid;
insert into inspection_findings (id, inspection_id, agency_id, zone, type, gravite, confidence, decision, closeup_photo_id, photo_id, manual)
  select ('f0000000-0000-0000-0000-0000000000' || n::text || k::text)::uuid, ('12000000-0000-0000-0000-0000000000' || n::text || k::text)::uuid, 'aaaaaaaa-0000-0000-0000-000000000001', 'portiere_avant_droit', 'rayure', 'modere', 0.9, 'confirme',
         ('b0000000-0000-0000-0000-0000000000' || n::text || k::text)::uuid, ('b0000000-0000-0000-0000-0000000000' || n::text || k::text)::uuid, true
    from (values (1, 2), (2, 2), (3, 2), (7, 2), (4, 3), (5, 3), (6, 3)) as v(n, k);
set session_replication_role = origin;

set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a1');
select pg_temp.try('validation constat voiture ' || n::text, 'select public.validate_inspection_state(''12000000-0000-0000-0000-0000000000' || n::text || k::text || ''')') from (values (1, 2), (2, 2), (3, 2), (7, 2), (4, 3), (5, 3), (6, 3)) as v(n, k);
create temp table dmg as select ('f1000000-0000-0000-0000-00000000000' || n::text)::uuid as vid, n from generate_series(1, 7) n;
grant select on dmg to authenticated;
create temp view att as select n, d.attribution, d.attributed_rental_id from dmg join vehicle_damages d on d.vehicle_id = dmg.vid;
grant select on att to authenticated;

-- ===== Cas 1 : retour de N-1 inspecté, dommage vu au départ de N → agence
select pg_temp.ck('cas 1 : retour de N-1 inspecté → « agence »', (select attribution = 'agence' and attributed_rental_id is null from att where n = 1));
-- ===== Cas 2 : retour de N-1 non inspecté → incertaine, N-1 candidate
select pg_temp.ck('cas 2a : retour de N-1 SAUTÉ → « incertaine » (jamais « agence » seule), N-1 candidate', (select attribution = 'incertaine' and attributed_rental_id = 'a2000000-0000-0000-0000-000000000001' from att where n = 2));
select pg_temp.ck('cas 2b : retour de N-1 ABSENT → « incertaine », N-1 candidate', (select attribution = 'incertaine' and attributed_rental_id = 'a3000000-0000-0000-0000-000000000001' from att where n = 3));
-- ===== Cas 3 : absent au départ de N, présent au retour de N → client de N
select pg_temp.ck('cas 3 : départ de N inspecté, dommage au retour → « location » (N)', (select attribution = 'location' and attributed_rental_id = 'a4000000-0000-0000-0000-000000000002' from att where n = 4));
-- ===== Cas 4 : départ de N sauté ou absent → incertaine
select pg_temp.ck('cas 4a : départ de N SAUTÉ → « incertaine »', (select attribution = 'incertaine' and attributed_rental_id = 'a5000000-0000-0000-0000-000000000002' from att where n = 5));
select pg_temp.ck('cas 4b : départ de N ABSENT → « incertaine »', (select attribution = 'incertaine' and attributed_rental_id = 'a6000000-0000-0000-0000-000000000002' from att where n = 6));
-- ===== Première location de la voiture : rien avant → agence
select pg_temp.ck('première location : dommage vu au départ → « agence »', (select attribution = 'agence' and attributed_rental_id is null from att where n = 7));

-- ===== Le chat applique exactement la même règle, sans désigner de client en cas d'incertitude
create temp table h as select jsonb_array_elements(public.chat_tool_damage_history('Logan', null, 'aaaaaaaa-0000-0000-0000-000000000001')) as j;
grant select on h to authenticated;
select pg_temp.ck('chat cas 1 : agence', (select j ->> 'attribution' = 'agence' and j -> 'responsible' ->> 'type' = 'agency' from h where j ->> 'vehicle_id' = 'f1000000-0000-0000-0000-000000000001'));
select pg_temp.ck('chat cas 2 : attribution incertaine, aucun client désigné', (select j ->> 'attribution' = 'incertaine' and j -> 'responsible' ->> 'type' = 'unknown' and j -> 'responsible' ->> 'customer' is null and j -> 'responsible' ->> 'reason' = 'previous_return_not_inspected' from h where j ->> 'vehicle_id' = 'f1000000-0000-0000-0000-000000000002'));
select pg_temp.ck('chat cas 3 : client de N', (select j ->> 'attribution' = 'location' and j -> 'responsible' ->> 'customer' = 'Client Deux' from h where j ->> 'vehicle_id' = 'f1000000-0000-0000-0000-000000000004'));
select pg_temp.ck('chat cas 4 : attribution incertaine (départ sauté)', (select j ->> 'attribution' = 'incertaine' and j -> 'responsible' ->> 'customer' is null and j -> 'responsible' ->> 'reason' = 'departure_skipped' from h where j ->> 'vehicle_id' = 'f1000000-0000-0000-0000-000000000005'));
-- ===== Une autre agence n'a aucun accès à la règle
select pg_temp.as_user('00000000-0000-0000-0000-0000000000b1');
select pg_temp.try('autre agence : la règle interne n''est pas appelable', $$select public.damage_attribution('12000000-0000-0000-0000-000000000012')$$, 'permission denied');
select pg_temp.ck('autre agence : le chat ne montre rien', (select public.chat_tool_damage_history('Logan', null, null) = '[]'::jsonb));

reset role;
select case when ok then 'OK  ' else 'FAIL' end as r, name, case when ok then '' else detail end as detail from res order by n;
