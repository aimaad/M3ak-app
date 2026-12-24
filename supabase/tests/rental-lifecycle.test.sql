-- Tests SQL : cycle de vie d'une location et de la voiture pour chaque statut affiché (a_venir, sur_la_route, retour_aujourdhui, en_retard, a_cloturer, terminee, annulee), clôture, annulations, prolongation, client bloqué.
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
create function pg_temp.complete(r text, c text) returns void language plpgsql as $$
begin
  perform public.complete_rental_with_contract(p_rental_id => r::uuid, p_contract_id => c::uuid, p_km_retour => 1800, p_carburant_retour => 50, p_etat_retour => 'bon', p_accessoires_retour => '[]'::jsonb, p_observations_retour => null, p_retard_minutes => 0, p_frais_retard_propose => 0, p_frais_carburant_propose => 0, p_frais_justification => null, p_appliquer_frais => false);
end $$;
create function pg_temp.vstat(v text) returns text language sql as $$ select statut::text from public.vehicles where id = v::uuid $$;
create function pg_temp.rstat(r text) returns text language sql as $$ select statut::text from public.rentals where id = r::uuid $$;
create function pg_temp.disp(r text) returns text language sql as $$ select display_status from public.rentals_v where id = r::uuid $$;
grant execute on function pg_temp.complete(text, text), pg_temp.vstat(text), pg_temp.rstat(text), pg_temp.disp(text) to authenticated;

set session_replication_role = replica;
insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000000a1', 'own@x.test'), ('00000000-0000-0000-0000-0000000000a2', 'emp@x.test');
insert into agencies (id, nom, created_by) values ('aaaaaaaa-0000-0000-0000-000000000001', 'Agence A', '00000000-0000-0000-0000-0000000000a1');
insert into agency_members (agency_id, user_id, role, nom_complet) values
  ('aaaaaaaa-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000a1', 'owner', 'Propriétaire'),
  ('aaaaaaaa-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000a2', 'employee', 'Employé');
insert into agency_departure_policies (agency_id, inspection_depart_mode, inspection_retour_mode, employees_can_collect) values ('aaaaaaaa-0000-0000-0000-000000000001', 'facultative', 'facultative', true);
insert into customers (id, agency_id, nom_complet, telephone) values
  ('c1000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'Client Un', '0661000001'),
  ('c2000000-0000-0000-0000-000000000002', 'aaaaaaaa-0000-0000-0000-000000000001', 'Client Deux', '0661000002');
insert into vehicles (id, agency_id, immatriculation, marque, modele, prix_jour, statut)
  select ('f' || n || '000000-0000-0000-0000-00000000000' || n)::uuid, 'aaaaaaaa-0000-0000-0000-000000000001', n || '-A-' || n, 'M', 'X' || n, 300, case when n in (2,3,4,5,6) then 'en_location' else 'disponible' end::public.vehicle_status
  from generate_series(1, 9) as n;
-- fin « aujourd'hui » : 23 h 59 heure du Maroc (stable pendant toute l'exécution du test)
create temp table eod as select ((date_trunc('day', now() at time zone 'Africa/Casablanca') + interval '23 hours 59 minutes') at time zone 'Africa/Casablanca') as t;
insert into rentals (id, agency_id, vehicle_id, customer_id, statut, date_debut_prevue, date_fin_prevue, date_depart_reel) values
  ('a1000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'f1000000-0000-0000-0000-000000000001', 'c1000000-0000-0000-0000-000000000001', 'reservee', now() + interval '5 days', now() + interval '7 days', null),
  ('a2000000-0000-0000-0000-000000000002', 'aaaaaaaa-0000-0000-0000-000000000001', 'f2000000-0000-0000-0000-000000000002', 'c1000000-0000-0000-0000-000000000001', 'en_cours', now() - interval '1 day', now() + interval '3 days', now() - interval '1 day'),
  ('a3000000-0000-0000-0000-000000000003', 'aaaaaaaa-0000-0000-0000-000000000001', 'f3000000-0000-0000-0000-000000000003', 'c1000000-0000-0000-0000-000000000001', 'en_cours', now() - interval '2 days', (select t from eod), now() - interval '2 days'),
  ('a4000000-0000-0000-0000-000000000004', 'aaaaaaaa-0000-0000-0000-000000000001', 'f4000000-0000-0000-0000-000000000004', 'c1000000-0000-0000-0000-000000000001', 'en_cours', now() - interval '4 days', now() - interval '2 hours', now() - interval '4 days'),
  ('a5000000-0000-0000-0000-000000000005', 'aaaaaaaa-0000-0000-0000-000000000001', 'f5000000-0000-0000-0000-000000000005', 'c1000000-0000-0000-0000-000000000001', 'en_cours', now() - interval '1 day', now() + interval '2 days', null);
insert into contracts (id, agency_id, rental_id, statut, customer_nom, vehicle_immatriculation, vehicle_marque, vehicle_modele, date_debut_prevue, date_fin_prevue)
  select ('c' || n || '000000-0000-0000-0000-00000000000' || n)::uuid, 'aaaaaaaa-0000-0000-0000-000000000001', ('a' || n || '000000-0000-0000-0000-00000000000' || n)::uuid, 'en_cours', 'Client Un', n || '-A-' || n, 'M', 'X', now() - interval '3 days', now() + interval '1 day'
  from generate_series(2, 4) as n;
-- locations 2 (inspection de retour faite) : voiture libérée à la clôture ; location 3 : aucune inspection de retour
insert into inspections (id, agency_id, rental_id, vehicle_id, type, version, etat, statut, skipped) values
  ('12000000-0000-0000-0000-000000000002', 'aaaaaaaa-0000-0000-0000-000000000001', 'a2000000-0000-0000-0000-000000000002', 'f2000000-0000-0000-0000-000000000002', 'retour', 2, 'analysee', 'terminee', false);
set session_replication_role = origin;

set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a1');

-- ================================================================ 1. Chaque statut affiché
select pg_temp.ck('statut : réservée dans 5 jours → a_venir', pg_temp.disp('a1000000-0000-0000-0000-000000000001') = 'a_venir', pg_temp.disp('a1000000-0000-0000-0000-000000000001'));
select pg_temp.ck('statut : en cours, retour dans 3 jours → sur_la_route', pg_temp.disp('a2000000-0000-0000-0000-000000000002') = 'sur_la_route', pg_temp.disp('a2000000-0000-0000-0000-000000000002'));
select pg_temp.ck('statut : en cours, retour prévu ce soir → retour_aujourdhui', pg_temp.disp('a3000000-0000-0000-0000-000000000003') = 'retour_aujourdhui', pg_temp.disp('a3000000-0000-0000-0000-000000000003'));
select pg_temp.ck('statut : en cours, retour dépassé → en_retard', pg_temp.disp('a4000000-0000-0000-0000-000000000004') = 'en_retard', pg_temp.disp('a4000000-0000-0000-0000-000000000004'));
select pg_temp.ck('statut : en cours sans départ réel enregistré → a_venir (jamais « sur la route »)', pg_temp.disp('a5000000-0000-0000-0000-000000000005') = 'a_venir', pg_temp.disp('a5000000-0000-0000-0000-000000000005'));

-- ================================================================ 2. Terminer une location : statut « terminée » et voiture libre
select pg_temp.ck('avant clôture : la voiture 2 est « en location »', pg_temp.vstat('f2000000-0000-0000-0000-000000000002') = 'en_location');
select pg_temp.try('un même véhicule ne peut pas être loué deux fois en même temps', $$insert into rentals (agency_id, vehicle_id, customer_id, statut, date_debut_prevue, date_fin_prevue) values ('aaaaaaaa-0000-0000-0000-000000000001', 'f2000000-0000-0000-0000-000000000002', 'c2000000-0000-0000-0000-000000000002', 'reservee', now(), now() + interval '2 days')$$, 'rental_overlap');
select pg_temp.try('terminer la location 2 (inspection de retour faite)', $$select pg_temp.complete('a2000000-0000-0000-0000-000000000002', 'c2000000-0000-0000-0000-000000000002')$$);
select pg_temp.ck('après clôture : la location est TERMINÉE', pg_temp.rstat('a2000000-0000-0000-0000-000000000002') = 'terminee', pg_temp.rstat('a2000000-0000-0000-0000-000000000002'));
select pg_temp.ck('après clôture : plus rien à régler → affichée « terminee »', pg_temp.disp('a2000000-0000-0000-0000-000000000002') = 'terminee', pg_temp.disp('a2000000-0000-0000-0000-000000000002'));
select pg_temp.ck('après clôture : la voiture est DISPONIBLE', pg_temp.vstat('f2000000-0000-0000-0000-000000000002') = 'disponible', pg_temp.vstat('f2000000-0000-0000-0000-000000000002'));
select pg_temp.try('et on peut la relouer tout de suite, sur les mêmes dates', $$insert into rentals (id, agency_id, vehicle_id, customer_id, statut, date_debut_prevue, date_fin_prevue) values ('a6000000-0000-0000-0000-000000000006', 'aaaaaaaa-0000-0000-0000-000000000001', 'f2000000-0000-0000-0000-000000000002', 'c2000000-0000-0000-0000-000000000002', 'reservee', now(), now() + interval '2 days')$$);
select pg_temp.try('terminer la location 3 (aucune inspection de retour)', $$select pg_temp.complete('a3000000-0000-0000-0000-000000000003', 'c3000000-0000-0000-0000-000000000003')$$);
select pg_temp.ck('sans inspection de retour : terminée, voiture « à inspecter »', pg_temp.rstat('a3000000-0000-0000-0000-000000000003') = 'terminee' and pg_temp.vstat('f3000000-0000-0000-0000-000000000003') = 'a_inspecter');
select pg_temp.try('même « à inspecter », la voiture reste réservable', $$insert into rentals (agency_id, vehicle_id, customer_id, statut, date_debut_prevue, date_fin_prevue) values ('aaaaaaaa-0000-0000-0000-000000000001', 'f3000000-0000-0000-0000-000000000003', 'c2000000-0000-0000-0000-000000000002', 'reservee', now() + interval '1 day', now() + interval '3 days')$$);
select pg_temp.try('terminer la location 4 (en retard)', $$select pg_temp.complete('a4000000-0000-0000-0000-000000000004', 'c4000000-0000-0000-0000-000000000004')$$);
select pg_temp.ck('en retard puis rendue : terminée (plus « en_retard »)', pg_temp.rstat('a4000000-0000-0000-0000-000000000004') = 'terminee' and pg_temp.disp('a4000000-0000-0000-0000-000000000004') = 'terminee', pg_temp.disp('a4000000-0000-0000-0000-000000000004'));
select pg_temp.try('une location terminée ne peut pas repasser « en cours »', $$update rentals set statut = 'en_cours' where id = 'a2000000-0000-0000-0000-000000000002'$$, '');
select pg_temp.ck('… et elle reste terminée', pg_temp.rstat('a2000000-0000-0000-0000-000000000002') = 'terminee');
select pg_temp.try('une location terminée ne peut pas être prolongée', $$select extend_rental('a2000000-0000-0000-0000-000000000002', now() + interval '5 days', 'distance', 'au_retour')$$, 'rental_not_extendable');

-- ================================================================ 3. À clôturer : caution, paiement
reset role;
set session_replication_role = replica;
insert into rentals (id, agency_id, vehicle_id, customer_id, statut, date_debut_prevue, date_fin_prevue, date_depart_reel, date_retour_reel, prix_total) values
  ('a7000000-0000-0000-0000-000000000007', 'aaaaaaaa-0000-0000-0000-000000000001', 'f7000000-0000-0000-0000-000000000007', 'c1000000-0000-0000-0000-000000000001', 'terminee', now() - interval '5 days', now() - interval '2 days', now() - interval '5 days', now() - interval '2 days', 0),
  ('a8000000-0000-0000-0000-000000000008', 'aaaaaaaa-0000-0000-0000-000000000001', 'f8000000-0000-0000-0000-000000000008', 'c1000000-0000-0000-0000-000000000001', 'terminee', now() - interval '5 days', now() - interval '2 days', now() - interval '5 days', now() - interval '2 days', 1000),
  ('a9000000-0000-0000-0000-000000000009', 'aaaaaaaa-0000-0000-0000-000000000001', 'f9000000-0000-0000-0000-000000000009', 'c1000000-0000-0000-0000-000000000001', 'terminee', now() - interval '5 days', now() - interval '2 days', now() - interval '5 days', now() - interval '2 days', 0);
insert into deposits (id, agency_id, rental_id, montant_bloque) values ('d7000000-0000-0000-0000-000000000007', 'aaaaaaaa-0000-0000-0000-000000000001', 'a7000000-0000-0000-0000-000000000007', 2000);
insert into payments (agency_id, rental_id, montant, methode, statut) values ('aaaaaaaa-0000-0000-0000-000000000001', 'a8000000-0000-0000-0000-000000000008', 400, 'especes', 'paye');
set session_replication_role = origin;
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a1');
select pg_temp.ck('terminée mais caution encore bloquée → a_cloturer', pg_temp.disp('a7000000-0000-0000-0000-000000000007') = 'a_cloturer', pg_temp.disp('a7000000-0000-0000-0000-000000000007'));
select pg_temp.ck('terminée mais reste 600 à payer → a_cloturer', pg_temp.disp('a8000000-0000-0000-0000-000000000008') = 'a_cloturer', pg_temp.disp('a8000000-0000-0000-0000-000000000008'));
select pg_temp.ck('terminée, rien à régler → terminee', pg_temp.disp('a9000000-0000-0000-0000-000000000009') = 'terminee', pg_temp.disp('a9000000-0000-0000-0000-000000000009'));
reset role;
set session_replication_role = replica;
update deposits set statut = 'restituee', montant_restitue = 2000 where id = 'd7000000-0000-0000-0000-000000000007';
insert into payments (agency_id, rental_id, montant, methode, statut) values ('aaaaaaaa-0000-0000-0000-000000000001', 'a8000000-0000-0000-0000-000000000008', 600, 'especes', 'paye');
set session_replication_role = origin;
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a1');
select pg_temp.ck('caution déjà rendue (résolue à la main), tout payé → terminee directement', pg_temp.disp('a7000000-0000-0000-0000-000000000007') = 'terminee', pg_temp.disp('a7000000-0000-0000-0000-000000000007'));
select pg_temp.ck('reste payé → la location passe de « à clôturer » à terminee', pg_temp.disp('a8000000-0000-0000-0000-000000000008') = 'terminee', pg_temp.disp('a8000000-0000-0000-0000-000000000008'));

-- ================================================================ 4. Annulations
select pg_temp.try('annuler une réservation (propriétaire)', $$update rentals set statut = 'annulee' where id = 'a1000000-0000-0000-0000-000000000001'$$);
select pg_temp.ck('réservation annulée → statut affiché « annulee »', pg_temp.disp('a1000000-0000-0000-0000-000000000001') = 'annulee', pg_temp.disp('a1000000-0000-0000-0000-000000000001'));
select pg_temp.try('les mêmes dates redeviennent louables après annulation', $$insert into rentals (agency_id, vehicle_id, customer_id, statut, date_debut_prevue, date_fin_prevue) values ('aaaaaaaa-0000-0000-0000-000000000001', 'f1000000-0000-0000-0000-000000000001', 'c2000000-0000-0000-0000-000000000002', 'reservee', now() + interval '5 days', now() + interval '7 days')$$);
select pg_temp.try('une location annulée ne peut plus changer de statut', $$update rentals set statut = 'confirmee' where id = 'a1000000-0000-0000-0000-000000000001'$$, '');
select pg_temp.ck('… et elle reste annulée', pg_temp.rstat('a1000000-0000-0000-0000-000000000001') = 'annulee');
select pg_temp.try('annuler un départ : refusé à un employé', format($f$select pg_temp.as_user('00000000-0000-0000-0000-0000000000a2'); select cancel_departure_error(%L, 'départ saisi par erreur')$f$, 'a5000000-0000-0000-0000-000000000005'), 'owner_only');
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a1');
select pg_temp.try('annuler un départ : motif obligatoire', $$select cancel_departure_error('a5000000-0000-0000-0000-000000000005', ' ')$$, 'motif_required');
select pg_temp.try('annuler un départ saisi par erreur (propriétaire, motif, aucun paiement)', $$select cancel_departure_error('a5000000-0000-0000-0000-000000000005', 'départ saisi par erreur')$$);
select pg_temp.ck('départ annulé → location annulée', pg_temp.rstat('a5000000-0000-0000-0000-000000000005') = 'annulee' and pg_temp.disp('a5000000-0000-0000-0000-000000000005') = 'annulee');
select pg_temp.ck('départ annulé → la voiture redevient disponible', pg_temp.vstat('f5000000-0000-0000-0000-000000000005') = 'disponible', pg_temp.vstat('f5000000-0000-0000-0000-000000000005'));

-- ================================================================ 5. Prolongation d'une location en route
select pg_temp.try('prolonger une location sur la route (+2 jours)', $$select extend_rental('a3000000-0000-0000-0000-000000000003', now() + interval '2 days', 'distance', 'au_retour')$$, 'rental_not_extendable');
reset role;
set session_replication_role = replica;
insert into rentals (id, agency_id, vehicle_id, customer_id, statut, date_debut_prevue, date_fin_prevue, date_depart_reel) values
  ('aa000000-0000-0000-0000-00000000000a', 'aaaaaaaa-0000-0000-0000-000000000001', 'f6000000-0000-0000-0000-000000000006', 'c1000000-0000-0000-0000-000000000001', 'en_cours', now() - interval '1 day', now() + interval '1 day', now() - interval '1 day');
set session_replication_role = origin;
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a1');
select pg_temp.try('prolonger une location réellement en route (+3 jours)', $$select extend_rental('aa000000-0000-0000-0000-00000000000a', now() + interval '4 days', 'distance', 'au_retour')$$);
select pg_temp.ck('la prolongation décale bien le retour prévu', (select date_fin_prevue > now() + interval '3 days' from rentals where id = 'aa000000-0000-0000-0000-00000000000a'));
select pg_temp.ck('et la location reste « sur la route »', pg_temp.disp('aa000000-0000-0000-0000-00000000000a') = 'sur_la_route', pg_temp.disp('aa000000-0000-0000-0000-00000000000a'));

-- ================================================================ 6. Client bloqué
select pg_temp.try('bloquer le client 2', $$select set_customer_blocked('c2000000-0000-0000-0000-000000000002', true, null)$$);
select pg_temp.try('un client bloqué ne peut plus louer', $$insert into rentals (agency_id, vehicle_id, customer_id, statut, date_debut_prevue, date_fin_prevue) values ('aaaaaaaa-0000-0000-0000-000000000001', 'f9000000-0000-0000-0000-000000000009', 'c2000000-0000-0000-0000-000000000002', 'reservee', now() + interval '20 days', now() + interval '21 days')$$, 'customer_blocked');
select pg_temp.try('débloquer le client 2', $$select set_customer_blocked('c2000000-0000-0000-0000-000000000002', false, null)$$);
select pg_temp.try('client débloqué : il peut louer à nouveau', $$insert into rentals (agency_id, vehicle_id, customer_id, statut, date_debut_prevue, date_fin_prevue) values ('aaaaaaaa-0000-0000-0000-000000000001', 'f9000000-0000-0000-0000-000000000009', 'c2000000-0000-0000-0000-000000000002', 'reservee', now() + interval '20 days', now() + interval '21 days')$$);
reset role;
select case when ok then 'OK  ' else 'FAIL' end as r, name, case when ok then '' else detail end as detail from res order by n;
