-- Tests SQL : tarifs masqués côté serveur (migration 0133) : vues, droits par colonne, fonctions de prix.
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
grant execute on function pg_temp.as_user(text), pg_temp.try(text, text, text), pg_temp.ck(text, boolean) to authenticated;

set session_replication_role = replica;
insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000000a1', 'own@x.test'), ('00000000-0000-0000-0000-0000000000b1', 'mgr@x.test'), ('00000000-0000-0000-0000-0000000000c1', 'emp@x.test'), ('00000000-0000-0000-0000-0000000000d1', 'out@x.test');
insert into agencies (id, nom, created_by) values ('aaaaaaaa-0000-0000-0000-000000000001', 'Agence A', '00000000-0000-0000-0000-0000000000a1');
insert into agency_members (agency_id, user_id, role, nom_complet) values
  ('aaaaaaaa-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000a1', 'owner', 'Propriétaire'),
  ('aaaaaaaa-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000b1', 'manager', 'Responsable'),
  ('aaaaaaaa-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000c1', 'employee', 'Employé');
insert into customers (id, agency_id, nom_complet, telephone) values ('c1000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'Client Un', '0661000001');
insert into vehicles (id, agency_id, immatriculation, marque, modele, prix_jour, statut) values ('f1000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', '1-A-1', 'Dacia', 'Logan', 300, 'disponible');
insert into rentals (id, agency_id, vehicle_id, customer_id, statut, date_debut_prevue, date_fin_prevue, duree_jours, prix_jour_applique, sous_total, accessoires_total, prix_total, caution_montant, acompte_prevu, acompte_paye) values
  ('a1000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'f1000000-0000-0000-0000-000000000001', 'c1000000-0000-0000-0000-000000000001', 'confirmee', timestamptz '2032-01-10 10:00+00', timestamptz '2032-01-14 10:00+00', 4, 300, 1200, 100, 1300, 2000, 500, 200);
insert into payments (id, agency_id, rental_id, montant, methode, statut) values ('b1000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'a1000000-0000-0000-0000-000000000001', 200, 'especes', 'paye');
insert into deposits (id, agency_id, rental_id, montant_bloque) values ('d1000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'a1000000-0000-0000-0000-000000000001', 2000);
set session_replication_role = origin;



insert into agency_departure_policies select (get_departure_policy('aaaaaaaa-0000-0000-0000-000000000001')).* on conflict do nothing;
select seed_agency_equipment('aaaaaaaa-0000-0000-0000-000000000001');
select seed_damage_tariff('aaaaaaaa-0000-0000-0000-000000000001');
select inspection_pricing_seed('aaaaaaaa-0000-0000-0000-000000000001');
create function pg_temp.setp(role_ text, see boolean, edit boolean) returns void language plpgsql as $$
begin
  if role_ = 'manager' then update agency_departure_policies set managers_can_see_amounts = see, managers_can_edit_amounts = edit where agency_id = 'aaaaaaaa-0000-0000-0000-000000000001';
  else update agency_departure_policies set employees_can_see_amounts = see, employees_can_edit_amounts = edit where agency_id = 'aaaaaaaa-0000-0000-0000-000000000001'; end if;
end $$;
grant execute on function pg_temp.setp(text, boolean, boolean) to authenticated;
update vehicles set prix_semaine = 1800, prix_mois = 6000 where id = 'f1000000-0000-0000-0000-000000000001';

set role authenticated;
-- propriétaire
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a1');
select pg_temp.ck('propriétaire : vehicles_v montre les 3 tarifs', (select prix_jour = 300 and prix_semaine = 1800 and prix_mois = 6000 and amounts_visible from vehicles_v));
select pg_temp.ck('propriétaire : damage_tariff_v montre les montants', (select count(*) = 30 and bool_and(amount is not null) from damage_tariff_v));
select pg_temp.ck('propriétaire : agency_equipment_v montre price', (select bool_or(price is not null) from agency_equipment_v));
select pg_temp.try('propriétaire : lecture directe prix_jour refusée (passe par la vue)', $$select prix_jour from vehicles$$, 'permission denied');
select pg_temp.try('propriétaire : lecture directe du barème refusée', $$select amount from damage_tariff$$, 'permission denied');
select pg_temp.try('propriétaire : select * sur équipements refusé', $$select * from agency_equipment$$, 'permission denied');
select pg_temp.try('colonnes non tarifaires lisibles en direct (immatriculation, statut)', $$select id, immatriculation, statut, kilometrage from vehicles$$);
select pg_temp.try('rental_base_price : plus appelable par un utilisateur', $$select * from rental_base_price('f1000000-0000-0000-0000-000000000001', now(), now() + interval '2 day')$$, 'permission denied');

-- responsable : voit par défaut ; réglage coupé → masqué
select pg_temp.as_user('00000000-0000-0000-0000-0000000000b1');
select pg_temp.ck('responsable (défaut) : voit les tarifs', (select prix_jour = 300 from vehicles_v));
reset role;
select pg_temp.setp('manager', false, false);
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-0000000000b1');
select pg_temp.ck('responsable sans « voir » : tarifs véhicule NULL, véhicule visible', (select count(*) = 1 and bool_and(prix_jour is null and prix_semaine is null and prix_mois is null and not amounts_visible and marque = 'Dacia') from vehicles_v));
select pg_temp.ck('responsable sans « voir » : barème NULL', (select count(*) = 30 and bool_and(amount is null) from damage_tariff_v));
select pg_temp.ck('responsable sans « voir » : équipements NULL', (select bool_and(price is null and daily_price is null) from agency_equipment_v));
select pg_temp.ck('responsable sans « voir » : coefficients NULL', (select bool_and(coefficient is null) from agency_category_coefficients_v));
select pg_temp.ck('responsable sans « voir » : réglages d''inspection NULL', (select bool_and(fuel_price_per_litre is null and late_fee_per_hour is null and cleaning_dirty is null and tobacco_odor is null) from agency_inspection_settings_v));
select pg_temp.ck('responsable sans « voir » : liste des accessoires louables sans prix', (select bool_and(daily_price is null) from list_rentable_accessories('aaaaaaaa-0000-0000-0000-000000000001', now(), now() + interval '2 day')));
select pg_temp.ck('responsable sans « voir » : l''outil du chat « flotte » sans prix', (select bool_and((v ->> 'daily_price') is null) from jsonb_array_elements(chat_tool_fleet() -> 'vehicles') v));
select pg_temp.ck('responsable sans « voir » : l''outil du chat « disponibilités » sans prix', (select bool_and((v ->> 'price_per_day') is null) from jsonb_array_elements(chat_tool_available_vehicles(now() + interval '30 day', now() + interval '31 day')) v));
-- employé : voit les véhicules, jamais les tarifs ; ne voit pas les tables de réglages
select pg_temp.as_user('00000000-0000-0000-0000-0000000000c1');
select pg_temp.ck('employé : véhicule visible, tarifs NULL', (select count(*) = 1 and bool_and(prix_jour is null and not amounts_visible) from vehicles_v));
select pg_temp.ck('employé : aucune ligne dans les vues de réglages (réservées aux responsables)', (select count(*) = 0 from damage_tariff_v) and (select count(*) = 0 from agency_equipment_v));
select pg_temp.ck('employé : accessoires louables sans prix', (select bool_and(daily_price is null) from list_rentable_accessories('aaaaaaaa-0000-0000-0000-000000000001', now(), now() + interval '2 day')));
-- anonyme et autre agence
select pg_temp.as_user('00000000-0000-0000-0000-0000000000d1');
select pg_temp.ck('hors agence : vehicles_v vide', (select count(*) = 0 from vehicles_v));
select pg_temp.try('anonyme : vues refusées', $$reset role; set role anon; select * from vehicles_v$$, 'permission denied');
reset role;
-- le prix d'une nouvelle location est calculé par le serveur, même pour qui ne voit pas les tarifs
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-0000000000c1');
select pg_temp.try('employé sans « voir » : crée une location, le serveur calcule le prix', $$insert into rentals (id, agency_id, vehicle_id, customer_id, statut, date_debut_prevue, date_fin_prevue) values ('a9000000-0000-0000-0000-000000000009', 'aaaaaaaa-0000-0000-0000-000000000001', 'f1000000-0000-0000-0000-000000000001', 'c1000000-0000-0000-0000-000000000001', 'en_attente_confirmation', timestamptz '2033-03-01 10:00+00', timestamptz '2033-03-04 10:00+00')$$);
reset role;
select pg_temp.ck('le serveur a calculé 3 jours × 300 = 900', (select prix_total = 900 and duree_jours = 3 from rentals where id = 'a9000000-0000-0000-0000-000000000009'));

select case when ok then 'OK  ' else 'FAIL' end as r, name, case when ok then '' else detail end as detail from res order by n;
