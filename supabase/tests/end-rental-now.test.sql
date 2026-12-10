-- Tests SQL : clôture avant la date prévue (migration 0120) : fin ramenée à maintenant, prix recalculé par le serveur, refus hors cas valides.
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
grant execute on function pg_temp.as_user(text), pg_temp.try(text, text, text) to authenticated;
create function pg_temp.ck(label text, cond boolean) returns void language plpgsql as $$ begin insert into res(name, ok, detail) values (label, coalesce(cond, false), ''); end $$;
grant execute on function pg_temp.ck(text, boolean) to authenticated;


set session_replication_role = replica;
insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000000a1', 'own@x.test'), ('00000000-0000-0000-0000-0000000000b1', 'other@x.test'), ('00000000-0000-0000-0000-0000000000c1', 'empA@x.test'), ('00000000-0000-0000-0000-0000000000c2', 'empB@x.test');
insert into agencies (id, nom, created_by) values ('aaaaaaaa-0000-0000-0000-000000000001', 'Agence A', '00000000-0000-0000-0000-0000000000a1'), ('bbbbbbbb-0000-0000-0000-000000000002', 'Agence B', '00000000-0000-0000-0000-0000000000b1');
insert into agency_members (agency_id, user_id, role, nom_complet) values ('aaaaaaaa-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000a1', 'owner', 'Propriétaire A'), ('bbbbbbbb-0000-0000-0000-000000000002', '00000000-0000-0000-0000-0000000000b1', 'owner', 'Propriétaire B');
insert into branches (id, agency_id, nom) values ('b1000000-0000-0000-0000-00000000000a', 'aaaaaaaa-0000-0000-0000-000000000001', 'Casa'), ('b2000000-0000-0000-0000-00000000000b', 'aaaaaaaa-0000-0000-0000-000000000001', 'Rabat');
insert into agency_members (agency_id, user_id, role, nom_complet, branch_id) values
  ('aaaaaaaa-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000c1', 'employee', 'Employé Casa', 'b1000000-0000-0000-0000-00000000000a'),
  ('aaaaaaaa-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000c2', 'employee', 'Employé Rabat', 'b2000000-0000-0000-0000-00000000000b');
insert into customers (id, agency_id, nom_complet, telephone) values ('c1000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'Client Un', '0661000001');
insert into vehicles (id, agency_id, immatriculation, marque, modele, prix_jour, statut, branch_id) values
  ('f1000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', '1-A-1', 'Dacia', 'Logan', 300, 'en_location', 'b1000000-0000-0000-0000-00000000000a'),
  ('f2000000-0000-0000-0000-000000000002', 'aaaaaaaa-0000-0000-0000-000000000001', '2-A-2', 'Renault', 'Clio', 300, 'en_location', null),
  ('f3000000-0000-0000-0000-000000000003', 'aaaaaaaa-0000-0000-0000-000000000001', '3-A-3', 'Kia', 'Rio', 300, 'disponible', null);
-- 1 : en cours, 2 jours et demi écoulés sur 7 prévus (le barème compte tout jour entamé : 3 jours). 2 : en cours mais DÉJÀ en retard. 3 : terminée.
insert into rentals (id, agency_id, vehicle_id, customer_id, statut, date_debut_prevue, date_fin_prevue, duree_jours, prix_jour_applique, sous_total, prix_total) values
  ('a1000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'f1000000-0000-0000-0000-000000000001', 'c1000000-0000-0000-0000-000000000001', 'en_cours', now() - interval '2 days 12 hours', now() + interval '4 days', 7, 300, 2100, 2100),
  ('a1000000-0000-0000-0000-000000000002', 'aaaaaaaa-0000-0000-0000-000000000001', 'f2000000-0000-0000-0000-000000000002', 'c1000000-0000-0000-0000-000000000001', 'en_cours', now() - interval '5 days', now() - interval '1 day', 4, 300, 1200, 1200),
  ('a1000000-0000-0000-0000-000000000003', 'aaaaaaaa-0000-0000-0000-000000000001', 'f3000000-0000-0000-0000-000000000003', 'c1000000-0000-0000-0000-000000000001', 'terminee', now() - interval '9 days', now() - interval '2 days', 7, 300, 2100, 2100);
insert into agency_departure_policies (agency_id, inspection_depart_mode, inspection_retour_mode, employees_can_collect) values ('aaaaaaaa-0000-0000-0000-000000000001', 'facultative', 'facultative', true);
insert into contracts (id, agency_id, rental_id, statut, customer_nom, vehicle_immatriculation, vehicle_marque, vehicle_modele, date_debut_prevue, date_fin_prevue) values
  ('c0000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'a1000000-0000-0000-0000-000000000001', 'en_cours', 'Client Un', '1-A-1', 'Dacia', 'Logan', now() - interval '2 days 12 hours', now() + interval '4 days');
set session_replication_role = origin;

set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-0000000000b1');
select pg_temp.try('un membre d''une autre agence ne peut pas raccourcir la location', $$select public.end_rental_now('a1000000-0000-0000-0000-000000000001')$$, 'rental_not_found');
select pg_temp.as_user('00000000-0000-0000-0000-0000000000c2');
select pg_temp.try('SÉCURITÉ : un employé d''une AUTRE filiale ne peut pas raccourcir la location', $$select public.end_rental_now('a1000000-0000-0000-0000-000000000001')$$, 'rental_not_found');
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a1');
select pg_temp.ck('rien n''a changé (prix toujours 2100)', (select prix_total = 2100 from rentals_v where id = 'a1000000-0000-0000-0000-000000000001'));
select pg_temp.try('une location en retard n''est pas « en avance »', $$select public.end_rental_now('a1000000-0000-0000-0000-000000000002')$$, 'rental_not_early');
select pg_temp.try('une location terminée ne peut pas être raccourcie', $$select public.end_rental_now('a1000000-0000-0000-0000-000000000003')$$, 'rental_not_in_progress');
select pg_temp.try('une location inconnue est refusée', $$select public.end_rental_now('a9999999-0000-0000-0000-000000000009')$$, 'rental_not_found');
select pg_temp.ck('rien n''a changé pour la location refusée (prix et fin inchangés)', (select prix_total = 1200 from rentals_v where id = 'a1000000-0000-0000-0000-000000000002'));
select pg_temp.try('retour en avance : la fin devient maintenant', $$select public.end_rental_now('a1000000-0000-0000-0000-000000000001')$$);
select pg_temp.ck('la fin est ramenée à maintenant', (select date_fin_prevue between now() - interval '1 minute' and now() + interval '1 minute' from rentals_v where id = 'a1000000-0000-0000-0000-000000000001'));
select pg_temp.ck('le prix est recalculé par le serveur (jour entamé = jour dû : 3 jours × 300 = 900, au lieu de 2100)', (select prix_total = 900 and duree_jours = 3 from rentals_v where id = 'a1000000-0000-0000-0000-000000000001'));
select pg_temp.try('une 2e demande est refusée (la fin est déjà maintenant)', $$select public.end_rental_now('a1000000-0000-0000-0000-000000000001')$$, 'rental_not_early');
select pg_temp.try('puis la clôture du retour passe (voiture en location, location raccourcie)', $$select public.complete_rental_with_contract(p_rental_id => 'a1000000-0000-0000-0000-000000000001', p_contract_id => 'c0000000-0000-0000-0000-000000000001', p_km_retour => 1800, p_carburant_retour => 50, p_etat_retour => 'bon', p_accessoires_retour => '[]'::jsonb, p_observations_retour => null, p_retard_minutes => 0, p_frais_retard_propose => 0, p_frais_carburant_propose => 0, p_frais_justification => null, p_appliquer_frais => false)$$);
select pg_temp.ck('la location est terminée et la voiture à inspecter', (select r.statut::text = 'terminee' and v.statut::text = 'a_inspecter' from rentals_v r join vehicles v on v.id = r.vehicle_id where r.id = 'a1000000-0000-0000-0000-000000000001'));
reset role;

select case when ok then 'OK  ' else 'FAIL' end as r, name, case when ok then '' else detail end as detail from res order by n;
