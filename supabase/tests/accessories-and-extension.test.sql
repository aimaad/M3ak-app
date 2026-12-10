-- Tests SQL : accessoires loués (prix serveur, stock, employé sans prix) et prolongation réelle d'un retour en retard (migration 0099).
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
insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000000a1', 'owner@x.test'), ('00000000-0000-0000-0000-0000000000a3', 'emp@x.test');
insert into agencies (id, nom, created_by) values ('aaaaaaaa-0000-0000-0000-000000000001', 'Agence A', '00000000-0000-0000-0000-0000000000a1');
insert into agency_members (agency_id, user_id, role, nom_complet) values
  ('aaaaaaaa-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000a1', 'owner', 'Owner'),
  ('aaaaaaaa-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000a3', 'employee', 'Employé');
insert into customers (id, agency_id, nom_complet, telephone) values ('c1000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'Client Un', '0661000001');
insert into vehicles (id, agency_id, immatriculation, marque, modele, prix_jour) values
  ('f1000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', '1-A-1', 'Dacia', 'Sandero', 300),
  ('f1000000-0000-0000-0000-000000000002', 'aaaaaaaa-0000-0000-0000-000000000001', '2-A-2', 'Dacia', 'Logan', 300);
-- r1 : 2 jours à venir (accessoires) ; r2 : même période (stock) ; r3 : en cours, rendue en retard ; r4 : réservée juste après r3
insert into rentals (id, agency_id, vehicle_id, customer_id, statut, date_debut_prevue, date_fin_prevue) values
  ('a1000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'f1000000-0000-0000-0000-000000000001', 'c1000000-0000-0000-0000-000000000001', 'confirmee', now() + interval '10 days', now() + interval '12 days'),
  ('a1000000-0000-0000-0000-000000000002', 'aaaaaaaa-0000-0000-0000-000000000001', 'f1000000-0000-0000-0000-000000000002', 'c1000000-0000-0000-0000-000000000001', 'confirmee', now() + interval '10 days', now() + interval '12 days'),
  ('a1000000-0000-0000-0000-000000000003', 'aaaaaaaa-0000-0000-0000-000000000001', 'f1000000-0000-0000-0000-000000000001', 'c1000000-0000-0000-0000-000000000001', 'confirmee', now() - interval '5 days' - interval '90 minutes', now() - interval '90 minutes'),
  ('a1000000-0000-0000-0000-000000000004', 'aaaaaaaa-0000-0000-0000-000000000001', 'f1000000-0000-0000-0000-000000000001', 'c1000000-0000-0000-0000-000000000001', 'reservee', now() - interval '30 minutes', now() + interval '3 days');
set session_replication_role = origin;
-- les triggers de prix ne tournent pas en mode « replica » : on les relance pour les 4 locations
update rentals set frais_supplementaires = 1; update rentals set frais_supplementaires = 0;
insert into deposits (rental_id, agency_id, montant_bloque) values ('a1000000-0000-0000-0000-000000000003', 'aaaaaaaa-0000-0000-0000-000000000001', 5000);

set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a1');
select public.ensure_inspection_pricing('aaaaaaaa-0000-0000-0000-000000000001');
select count(*) from list_rentable_accessories('aaaaaaaa-0000-0000-0000-000000000001', now(), now() + interval '1 day');

-- ----- valeurs par défaut
select pg_temp.ck('4 accessoires louables par défaut (30 / 20 / 40 / 10 MAD par jour)', (select count(*) = 4 and sum(daily_price) = 100 from agency_equipment_v where rentable));
select pg_temp.ck('le prix de remplacement reste celui de la liste (siège bébé 1 200)', (select price = 1200 from agency_equipment_v where key = 'siege_bebe'));

-- ----- prix calculé par le serveur
select public.set_rental_accessory('a1000000-0000-0000-0000-000000000001', 'siege_bebe', 1);
select pg_temp.ck('siège bébé × 2 jours = 60 MAD, posé par le serveur', (select line_total = 60 and unit_price = 30 and days = 2 from rental_accessories where rental_id = 'a1000000-0000-0000-0000-000000000001'));
select pg_temp.ck('le prix de la location suit (600 + 60)', (select prix_total = 660 and accessoires_total = 60 from rentals_v where id = 'a1000000-0000-0000-0000-000000000001'));
select public.set_rental_accessory('a1000000-0000-0000-0000-000000000001', 'siege_bebe', 2);
select pg_temp.ck('quantité 2 : 120 MAD', (select accessoires_total = 120 and prix_total = 720 from rentals_v where id = 'a1000000-0000-0000-0000-000000000001'));
select pg_temp.try('un accessoire non louable est refusé', $$select public.set_rental_accessory('a1000000-0000-0000-0000-000000000001', 'cric', 1)$$, 'accessory_not_rentable');
update rental_accessories set unit_price = 1;
select pg_temp.ck('personne ne peut imposer un prix directement (la ligne garde 30 MAD / jour)', (select unit_price = 30 from rental_accessories where equipment_key = 'siege_bebe' and rental_id = 'a1000000-0000-0000-0000-000000000001'));
select pg_temp.ck('le propriétaire voit les prix', (select count(*) = 1 and bool_and(line_total = 120 and unit_price = 30) from list_rental_accessories('a1000000-0000-0000-0000-000000000001')));
select public.set_rental_accessory('a1000000-0000-0000-0000-000000000001', 'siege_bebe', 0);
select pg_temp.ck('retirer : le total revient à 600', (select accessoires_total = 0 and prix_total = 600 from rentals_v where id = 'a1000000-0000-0000-0000-000000000001'));

-- ----- employé : choisit sans voir un prix
select public.set_rental_accessory('a1000000-0000-0000-0000-000000000001', 'gps', 1);
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a3');
select pg_temp.ck('employé : voit l''accessoire et la quantité, aucun prix', (select count(*) = 1 and bool_and(unit_price is null and line_total is null and quantity = 1) from list_rental_accessories('a1000000-0000-0000-0000-000000000001')));
select pg_temp.ck('employé : le catalogue loué n''a pas de prix', (select count(*) = 4 and bool_and(daily_price is null) from list_rentable_accessories('aaaaaaaa-0000-0000-0000-000000000001', now() + interval '10 days', now() + interval '12 days')));
select pg_temp.try('employé : ajoute un accessoire', $$select public.set_rental_accessory('a1000000-0000-0000-0000-000000000001', 'chargeur_cable', 1)$$);
reset role; -- lecture hors utilisateur : l'employé ne relit plus les montants (0127)
select pg_temp.ck('employé : le prix est tout de même calculé par le serveur (600 + 80 + 20)', (select prix_total = 700 from rentals where id = 'a1000000-0000-0000-0000-000000000001'));
set role authenticated;
select pg_temp.try('employé : ne lit pas la table directement', $$select 1 from rental_accessories$$);
select pg_temp.ck('employé : lecture directe vide', (select count(*) = 0 from rental_accessories));

-- ----- stock
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a1');
update agency_equipment set stock = 2 where key = 'siege_bebe';
select public.set_rental_accessory('a1000000-0000-0000-0000-000000000001', 'siege_bebe', 2);
select pg_temp.try('stock : un 3e siège sur la même période est refusé', $$select public.set_rental_accessory('a1000000-0000-0000-0000-000000000002', 'siege_bebe', 1)$$, 'accessory_out_of_stock');
select pg_temp.ck('stock : 0 disponible sur la période', (select available = 0 from list_rentable_accessories('aaaaaaaa-0000-0000-0000-000000000001', now() + interval '10 days', now() + interval '12 days') where key = 'siege_bebe'));
select pg_temp.ck('stock : 2 disponibles hors période', (select available = 2 from list_rentable_accessories('aaaaaaaa-0000-0000-0000-000000000001', now() + interval '30 days', now() + interval '32 days') where key = 'siege_bebe'));
select pg_temp.ck('stock illimité par défaut (GPS)', (select available is null from list_rentable_accessories('aaaaaaaa-0000-0000-0000-000000000001', now() + interval '10 days', now() + interval '12 days') where key = 'gps'));

-- ----- inspection : les accessoires loués apparaissent avec leur quantité
select pg_temp.ck('inspection : essentiels + accessoires loués de CETTE location', (select count(*) filter (where key = 'siege_bebe' and quantity = 2) = 1 and count(*) filter (where key = 'gps') = 1 from list_inspection_equipment('aaaaaaaa-0000-0000-0000-000000000001', 'a1000000-0000-0000-0000-000000000001')));
select pg_temp.ck('inspection d''une autre location : pas de siège bébé', (select count(*) = 0 from list_inspection_equipment('aaaaaaaa-0000-0000-0000-000000000001', 'a1000000-0000-0000-0000-000000000002') where key = 'siege_bebe'));

-- ----- accessoire manquant au retour = retenue au prix de remplacement × quantité
reset role;
select set_config('m3ak.test', '1', false);
set session_replication_role = replica;
insert into inspections (id, agency_id, rental_id, vehicle_id, type, version, equipment) values
  ('12000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'a1000000-0000-0000-0000-000000000003', 'f1000000-0000-0000-0000-000000000001', 'depart', 2, '{"siege_bebe":"present"}');
set session_replication_role = origin;
insert into rental_accessories (agency_id, rental_id, equipment_key, quantity) values ('aaaaaaaa-0000-0000-0000-000000000001', 'a1000000-0000-0000-0000-000000000003', 'siege_bebe', 1);
set session_replication_role = replica;
update rentals set statut = 'en_cours' where id = 'a1000000-0000-0000-0000-000000000003';
set session_replication_role = origin;
update inspections set etat = 'signee', statut = 'terminee' where id = '12000000-0000-0000-0000-000000000001';
insert into inspections (id, agency_id, rental_id, vehicle_id, type, version, equipment) values
  ('12000000-0000-0000-0000-000000000002', 'aaaaaaaa-0000-0000-0000-000000000001', 'a1000000-0000-0000-0000-000000000003', 'f1000000-0000-0000-0000-000000000001', 'retour', 2, '{"siege_bebe":"missing"}');
update inspections set etat = 'analysee', statut = 'terminee' where id = '12000000-0000-0000-0000-000000000002';
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a1');
update agency_inspection_settings set late_mode = 'extend', late_extension_prorata = false;
select public.compute_deposit_settlement('a1000000-0000-0000-0000-000000000003');
select pg_temp.ck('siège bébé manquant : 1 200 (prix de remplacement)', (select sum(amount) = 1200 from deposit_settlement_lines l join deposit_settlements s on s.id = l.settlement_id where s.rental_id = 'a1000000-0000-0000-0000-000000000003' and l.kind = 'equipement'));
select pg_temp.ck('retard en mode prolongation : ligne « prolongation » (1 jour = 300 + 30 du siège), pas de ligne « retard »',
  (select count(*) filter (where kind = 'prolongation') = 1 and count(*) filter (where kind = 'retard') = 0 and sum(amount) filter (where kind = 'prolongation') = 330 from deposit_settlement_lines l join deposit_settlements s on s.id = l.settlement_id where s.rental_id = 'a1000000-0000-0000-0000-000000000003'));

-- ----- clôture : vraie prolongation (tâche système : pas d'utilisateur connecté)
reset role;
select set_config('request.jwt.claim.sub', '', false);
update rentals set statut = 'terminee', date_retour_reel = now() where id = 'a1000000-0000-0000-0000-000000000003';
select pg_temp.ck('une prolongation réelle est enregistrée', (select count(*) = 1 and bool_and(minutes_late >= 90 and amount = 330) from rental_extensions where rental_id = 'a1000000-0000-0000-0000-000000000003'));
select pg_temp.ck('la date de fin devient l''heure réelle du retour (± 1 min)', (select abs(extract(epoch from (date_fin_prevue - now()))) < 120 from rentals where id = 'a1000000-0000-0000-0000-000000000003'));
select pg_temp.ck('le prix de la location suit la prolongation (6 jours × 330)', (select prix_total = 1980 from rentals where id = 'a1000000-0000-0000-0000-000000000003'));
select pg_temp.ck('la ligne de retenue pointe vers la prolongation', (select count(*) = 1 from deposit_settlement_lines l join deposit_settlements s on s.id = l.settlement_id join rental_extensions e on e.id = l.extension_id where s.rental_id = 'a1000000-0000-0000-0000-000000000003' and l.kind = 'prolongation'));
select pg_temp.ck('le propriétaire est alerté : RES prévue après le retard', (select count(*) = 1 from notifications where kind = 'late_return_conflict' and recipient_id = '00000000-0000-0000-0000-0000000000a1' and link_id = 'a1000000-0000-0000-0000-000000000004'));


-- ----- la réservation suivante est marquée « à réaffecter » et le propriétaire voit les voitures libres
select pg_temp.ck('la réservation suivante est marquée « voiture en retard : à réaffecter »', (select reassign_reason = 'late_return' and reassign_since is not null from rentals where id = 'a1000000-0000-0000-0000-000000000004'));
select pg_temp.ck('la clôture a bien eu lieu malgré le chevauchement', (select statut = 'terminee' from rentals where id = 'a1000000-0000-0000-0000-000000000003'));
select pg_temp.ck('l''alerte nomme la voiture libre sur ce créneau (la Logan 2-A-2)', (select (params ->> 'cars') like '%2-A-2%' from notifications where kind = 'late_return_conflict' and recipient_id = '00000000-0000-0000-0000-0000000000a1' limit 1));
select pg_temp.ck('la voiture libre n''est pas la voiture en retard', (select count(*) = 0 from free_vehicles_for_system('aaaaaaaa-0000-0000-0000-000000000001', now() - interval '30 minutes', now() + interval '3 days', 'f1000000-0000-0000-0000-000000000001') where id = 'f1000000-0000-0000-0000-000000000001'));
update rentals set vehicle_id = 'f1000000-0000-0000-0000-000000000002', date_debut_prevue = date_debut_prevue + interval '20 days', date_fin_prevue = date_fin_prevue + interval '20 days' where id = 'a1000000-0000-0000-0000-000000000004';
select pg_temp.ck('réaffectée à une autre voiture : la marque disparaît', (select reassign_reason is null from rentals where id = 'a1000000-0000-0000-0000-000000000004'));

-- ----- la clôture n'est JAMAIS refusée, même si le traitement de prolongation échoue
set session_replication_role = replica;
insert into vehicles (id, agency_id, immatriculation, marque, modele, prix_jour) values ('f1000000-0000-0000-0000-000000000005', 'aaaaaaaa-0000-0000-0000-000000000001', '5-A-5', 'Kia', 'Picanto', 300);
insert into rentals (id, agency_id, vehicle_id, customer_id, statut, date_debut_prevue, date_fin_prevue) values
  ('a1000000-0000-0000-0000-000000000005', 'aaaaaaaa-0000-0000-0000-000000000001', 'f1000000-0000-0000-0000-000000000005', 'c1000000-0000-0000-0000-000000000001', 'en_cours', now() - interval '5 days' - interval '90 minutes', now() - interval '90 minutes');
set session_replication_role = origin;
alter table rental_extensions add constraint test_break check (minutes_late < 0) not valid;
update rentals set statut = 'terminee', date_retour_reel = now() where id = 'a1000000-0000-0000-0000-000000000005';
select pg_temp.ck('traitement en erreur : la clôture passe quand même', (select statut = 'terminee' from rentals where id = 'a1000000-0000-0000-0000-000000000005'));
select pg_temp.ck('traitement en erreur : aucune prolongation à moitié enregistrée', (select count(*) = 0 from rental_extensions where rental_id = 'a1000000-0000-0000-0000-000000000005'));
select pg_temp.ck('traitement en erreur : le propriétaire est alerté (« à faire à la main »)', (select count(*) = 1 from notifications where kind = 'late_extension_failed' and recipient_id = '00000000-0000-0000-0000-0000000000a1' and link_id = 'a1000000-0000-0000-0000-000000000005' and severity = 'urgent'));
alter table rental_extensions drop constraint test_break;

-- ----- réservation + accessoires en une seule opération
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a1');
select pg_temp.ck('(rappel) sièges bébé : stock 2, déjà 2 pris par la location 1 sur ces dates', (select available = 0 from list_rentable_accessories('aaaaaaaa-0000-0000-0000-000000000001', now() + interval '10 days', now() + interval '12 days') where key = 'siege_bebe'));
create temp table cnt as select (select count(*) from rentals) as r, (select count(*) from deposits) as d, (select count(*) from rental_accessories) as a;
grant all on cnt to authenticated;
select pg_temp.try('stock épuisé : la création est refusée, avec la clé de l''accessoire',
  $$select public.create_rental_with_accessories('aaaaaaaa-0000-0000-0000-000000000001', jsonb_build_object('vehicle_id', 'f1000000-0000-0000-0000-000000000005', 'customer_id', 'c1000000-0000-0000-0000-000000000001', 'statut', 'confirmee', 'date_debut_prevue', now() + interval '10 days', 'date_fin_prevue', now() + interval '12 days', 'caution_montant', 2000), '[{"key":"siege_bebe","quantity":1}]'::jsonb)$$, 'accessory_out_of_stock:siege_bebe');
select pg_temp.ck('stock épuisé : rien n''est créé (ni location, ni caution, ni accessoire)', (select (select count(*) from rentals_v) = c.r and (select count(*) from deposits_v) = c.d and (select count(*) from rental_accessories) = c.a from cnt c));
create temp table made (id uuid);
grant all on made to authenticated;
insert into made select public.create_rental_with_accessories('aaaaaaaa-0000-0000-0000-000000000001',
  jsonb_build_object('vehicle_id', 'f1000000-0000-0000-0000-000000000005', 'customer_id', 'c1000000-0000-0000-0000-000000000001', 'statut', 'confirmee', 'date_debut_prevue', now() + interval '40 days', 'date_fin_prevue', now() + interval '42 days', 'caution_montant', 2000),
  '[{"key":"siege_bebe","quantity":2},{"key":"gps","quantity":1}]'::jsonb);
select pg_temp.ck('stock suffisant : location, caution et accessoires créés ensemble', (select (select count(*) from rentals_v) = c.r + 1 and (select count(*) from deposits_v where montant_bloque = 2000) >= 1 and (select count(*) from rental_accessories) = c.a + 2 from cnt c));
select pg_temp.ck('le prix est calculé par le serveur (600 + 2×30×2 + 40×2 = 800)', (select prix_total = 800 from rentals_v where id = (select id from made)));
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a3');
insert into made select public.create_rental_with_accessories('aaaaaaaa-0000-0000-0000-000000000001',
  jsonb_build_object('vehicle_id', 'f1000000-0000-0000-0000-000000000005', 'customer_id', 'c1000000-0000-0000-0000-000000000001', 'statut', 'confirmee', 'date_debut_prevue', now() + interval '60 days', 'date_fin_prevue', now() + interval '62 days', 'caution_montant', 2000),
  '[{"key":"gps","quantity":1}]'::jsonb);
select pg_temp.ck('employé : peut créer avec accessoires, sans voir de prix', (select count(*) = 1 and bool_and(unit_price is null) from list_rental_accessories((select id from made offset 1 limit 1))));
select pg_temp.try('employé : ne peut toujours pas fixer une remise', $$select public.create_rental_with_accessories('aaaaaaaa-0000-0000-0000-000000000001', jsonb_build_object('vehicle_id', 'f1000000-0000-0000-0000-000000000005', 'customer_id', 'c1000000-0000-0000-0000-000000000001', 'statut', 'confirmee', 'date_debut_prevue', now() + interval '80 days', 'date_fin_prevue', now() + interval '82 days', 'remise_montant', 100), '[]'::jsonb)$$, 'amounts_edit_not_allowed');
select pg_temp.try('chevauchement : la création est refusée (rien de créé)', $$select public.create_rental_with_accessories('aaaaaaaa-0000-0000-0000-000000000001', jsonb_build_object('vehicle_id', 'f1000000-0000-0000-0000-000000000005', 'customer_id', 'c1000000-0000-0000-0000-000000000001', 'statut', 'confirmee', 'date_debut_prevue', now() + interval '40 days', 'date_fin_prevue', now() + interval '42 days'), '[]'::jsonb)$$, 'rental_overlap');

reset role;
select case when ok then 'OK  ' else 'FAIL' end as r, name, case when ok then '' else detail end as detail from res order by n;
