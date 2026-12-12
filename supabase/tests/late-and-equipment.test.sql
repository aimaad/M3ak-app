-- Tests SQL : règles de retard (3 modes), alerte de prolongation, équipements gérés par le propriétaire, prix copiés (migration 0098).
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
set session_replication_role = origin;

-- Une location en cours (voiture n° n, 300 MAD / jour), partie avec la nouvelle inspection, rendue avec `late` minutes de retard.
create function pg_temp.mk(n int, late int, dep_eq jsonb default null, ret_eq jsonb default null) returns uuid language plpgsql as $$
declare
  v uuid := ('f1000000-0000-0000-0000-' || lpad(n::text, 12, '0'))::uuid;
  r uuid := ('a1000000-0000-0000-0000-' || lpad(n::text, 12, '0'))::uuid;
  d uuid := ('12000000-0000-0000-0000-' || lpad((n * 2)::text, 12, '0'))::uuid;
  x uuid := ('12000000-0000-0000-0000-' || lpad((n * 2 + 1)::text, 12, '0'))::uuid;
begin
  set session_replication_role = replica;
  insert into vehicles (id, agency_id, immatriculation, marque, modele, prix_jour) values (v, 'aaaaaaaa-0000-0000-0000-000000000001', n || '-A-1', 'Dacia', 'Logan', 300);
  insert into rentals (id, agency_id, vehicle_id, customer_id, statut, date_debut_prevue, date_fin_prevue)
    values (r, 'aaaaaaaa-0000-0000-0000-000000000001', v, 'c1000000-0000-0000-0000-000000000001', 'en_cours', now() - make_interval(mins => late) - interval '5 days', now() - make_interval(mins => late));
  insert into deposits (rental_id, agency_id, montant_bloque) values (r, 'aaaaaaaa-0000-0000-0000-000000000001', 5000);
  set session_replication_role = origin;
  insert into inspections (id, agency_id, rental_id, vehicle_id, type, version, equipment) values (d, 'aaaaaaaa-0000-0000-0000-000000000001', r, v, 'depart', 2, dep_eq);
  update inspections set etat = 'signee', statut = 'terminee' where id = d;
  insert into inspections (id, agency_id, rental_id, vehicle_id, type, version, equipment) values (x, 'aaaaaaaa-0000-0000-0000-000000000001', r, v, 'retour', 2, ret_eq);
  update inspections set etat = 'analysee', statut = 'terminee' where id = x;
  return r;
end $$;
create function pg_temp.line(n int, k text) returns numeric language sql as $$
  select amount from deposit_settlement_lines l join deposit_settlements s on s.id = l.settlement_id where s.rental_id = ('a1000000-0000-0000-0000-' || lpad(n::text, 12, '0'))::uuid and l.kind = k $$;

select pg_temp.mk(1, 190); select pg_temp.mk(2, 300); select pg_temp.mk(3, 420); select pg_temp.mk(4, 1800); select pg_temp.mk(5, 3000);
select pg_temp.mk(6, 420); select pg_temp.mk(7, 50); select pg_temp.mk(8, 90); select pg_temp.mk(9, 1500); select pg_temp.mk(10, 90); select pg_temp.mk(11, 500);

set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a1');
select public.ensure_inspection_pricing('aaaaaaaa-0000-0000-0000-000000000001');
select pg_temp.ck('nouvelle agence : « à l''heure », tolérance 60 min, 50 MAD/h, plafonné à une journée', (select late_mode = 'hourly' and late_tolerance_minutes = 60 and late_fee_per_hour = 50 and late_cap_to_day and not late_extension_prorata from agency_inspection_settings_v));

-- ----- mode « facturer à l'heure »
select public.compute_deposit_settlement('a1000000-0000-0000-0000-000000000001');
select pg_temp.ck('3 h 10 de retard : 4 heures commencées × 50 = 200', pg_temp.line(1, 'retard') = 200);
select public.compute_deposit_settlement('a1000000-0000-0000-0000-000000000002');
select pg_temp.ck('5 h de retard : 5 × 50 = 250 (sous le plafond)', pg_temp.line(2, 'retard') = 250);
select public.compute_deposit_settlement('a1000000-0000-0000-0000-000000000003');
select pg_temp.ck('7 h de retard : 350 plafonné au prix d''une journée (300)', pg_temp.line(3, 'retard') = 300);
select public.compute_deposit_settlement('a1000000-0000-0000-0000-000000000004');
select pg_temp.ck('30 h : 1 journée (300) + 6 h plafonnées (300) = 600', pg_temp.line(4, 'retard') = 600);
select public.compute_deposit_settlement('a1000000-0000-0000-0000-000000000005');
select pg_temp.ck('50 h : 2 journées (600) + 2 h (100) = 700', pg_temp.line(5, 'retard') = 700);
select pg_temp.ck('la ligne dit sa base de calcul', (select basis = 'late:hourly:3000:60:50.00:1:2:2:300.00' from deposit_settlement_lines l join deposit_settlements s on s.id = l.settlement_id where s.rental_id = 'a1000000-0000-0000-0000-000000000005' and kind = 'retard'));
select public.compute_deposit_settlement('a1000000-0000-0000-0000-000000000007');
select pg_temp.ck('50 min de retard (dans la tolérance) : aucune ligne', pg_temp.line(7, 'retard') is null and pg_temp.line(7, 'prolongation') is null);
update agency_inspection_settings set late_cap_to_day = false;
select public.compute_deposit_settlement('a1000000-0000-0000-0000-000000000006');
select pg_temp.ck('plafond PERMANENT (migration 0144) : même en le désactivant, 7 h = 300 (prix d''une journée)', pg_temp.line(6, 'retard') = 300 and (select late_cap_to_day from agency_inspection_settings limit 1));

-- ----- mode « par jour » : chaque jour de retard ENTAMÉ au prix du jour
update agency_inspection_settings set late_mode = 'daily';
select public.compute_deposit_settlement('a1000000-0000-0000-0000-000000000004', true);
select pg_temp.ck('par jour : 30 h de retard = 2 jours entamés × 300 = 600', pg_temp.line(4, 'retard') = 600);
select pg_temp.ck('par jour : la ligne dit sa base de calcul', (select basis = 'late:daily:1800:60:2:300.00' from deposit_settlement_lines l join deposit_settlements s on s.id = l.settlement_id where s.rental_id = 'a1000000-0000-0000-0000-000000000004' and kind = 'retard'));
select public.compute_deposit_settlement('a1000000-0000-0000-0000-000000000003', true);
select pg_temp.ck('par jour : 7 h de retard = 1 jour entamé = 300', pg_temp.line(3, 'retard') = 300);
select public.compute_deposit_settlement('a1000000-0000-0000-0000-000000000007', true);
select pg_temp.ck('par jour : 50 min (dans la tolérance) : aucune ligne', pg_temp.line(7, 'retard') is null);

-- ----- mode « le client doit prolonger »
update agency_inspection_settings set late_mode = 'extend';
select public.compute_deposit_settlement('a1000000-0000-0000-0000-000000000008');
select pg_temp.ck('prolongation : 1 h 30 de retard = 1 jour entier au tarif du véhicule (300)', pg_temp.line(8, 'prolongation') = 300 and pg_temp.line(8, 'retard') is null);
select public.compute_deposit_settlement('a1000000-0000-0000-0000-000000000009');
select pg_temp.ck('prolongation : 25 h de retard = 2 jours (600)', pg_temp.line(9, 'prolongation') = 600);
update agency_inspection_settings set late_extension_prorata = true;
select public.compute_deposit_settlement('a1000000-0000-0000-0000-000000000010');
select pg_temp.ck('prolongation au prorata : 1 h 30 = 300 × 90 / 1440 = 18,75', pg_temp.line(10, 'prolongation') = 18.75);

-- ----- mode « ne pas facturer »
update agency_inspection_settings set late_mode = 'none';
select public.compute_deposit_settlement('a1000000-0000-0000-0000-000000000011');
select pg_temp.ck('« ne pas facturer » : aucune ligne de retard ni de prolongation', pg_temp.line(11, 'retard') is null and pg_temp.line(11, 'prolongation') is null);
select pg_temp.ck('le retard reste connu du dossier (heure de retour réelle de l''inspection)', (select started_at > (select date_fin_prevue from rentals where id = 'a1000000-0000-0000-0000-000000000011') from inspections where id = '12000000-0000-0000-0000-000000000023'));

-- ----- alerte « Retour dans 2 h : proposer une prolongation »
reset role;
update agency_inspection_settings set late_mode = 'hourly';
set session_replication_role = replica;
insert into vehicles (id, agency_id, immatriculation, marque, modele, prix_jour) values ('f1000000-0000-0000-0000-000000000099', 'aaaaaaaa-0000-0000-0000-000000000001', '99-A-1', 'Kia', 'Rio', 300);
insert into rentals (id, agency_id, vehicle_id, customer_id, statut, date_debut_prevue, date_fin_prevue) values
  ('a1000000-0000-0000-0000-000000000099', 'aaaaaaaa-0000-0000-0000-000000000001', 'f1000000-0000-0000-0000-000000000099', 'c1000000-0000-0000-0000-000000000001', 'en_cours', now() - interval '3 days', now() + interval '110 minutes');
set session_replication_role = origin;
select set_config('request.jwt.claim.sub', '', false);
select public.generate_extension_offers();
select pg_temp.ck('mode « à l''heure » : aucune alerte de prolongation', (select count(*) = 0 from notifications where kind = 'return_extend_offer'));
update agency_inspection_settings set late_mode = 'extend';
select public.generate_extension_offers();
select pg_temp.ck('mode « prolongation » : le propriétaire reçoit l''alerte (retour dans moins de 2 h)', (select count(*) = 1 from notifications where kind = 'return_extend_offer' and recipient_id = '00000000-0000-0000-0000-0000000000a1'));
select pg_temp.ck('l''alerte contient le numéro du client pour le message WhatsApp', (select params ->> 'phone' = '0661000001' and (params ->> 'hours')::int = 2 from notifications where kind = 'return_extend_offer' and recipient_id = '00000000-0000-0000-0000-0000000000a1'));
select public.generate_extension_offers();
select pg_temp.ck('jamais en double', (select count(*) = 1 from notifications where kind = 'return_extend_offer' and recipient_id = '00000000-0000-0000-0000-0000000000a1'));
select public.generate_extension_offers(now() - interval '30 days');
select pg_temp.ck('rien si le retour est dans plus de 2 h', (select count(*) = 1 from notifications where kind = 'return_extend_offer' and recipient_id = '00000000-0000-0000-0000-0000000000a1'));

-- ----- équipements : l'employé voit les noms, jamais les prix
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a3');
select pg_temp.ck('employé : la liste d''inspection contient les 8 essentiels', (select count(*) = 8 and array_agg(key order by key) = array['carte_grise', 'cle_demonte_roue', 'cle_telecommande', 'cric', 'extincteur', 'gilet', 'roue_secours', 'triangle'] from list_inspection_equipment('aaaaaaaa-0000-0000-0000-000000000001', null)));
select pg_temp.ck('employé : la fonction ne renvoie AUCUN prix (colonnes : key, label, category, sort, quantity)', pg_get_function_result('public.list_inspection_equipment(uuid, uuid)'::regprocedure) = 'TABLE(key text, label text, category text, sort integer, quantity integer)');
select pg_temp.ck('employé : aucun accès à la table des prix', (select count(*) = 0 from agency_equipment_v));
select pg_temp.try('employé : modifier un prix est refusé', $$update agency_equipment set price = 1 where key = 'cric'$$);

-- ----- le propriétaire gère la liste
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a1');
select pg_temp.ck('propriétaire : 18 équipements par défaut, prix du cahier des charges (le cric est resté à 300 : la tentative de l''employé n''a rien changé)', (select count(*) = 18 and sum(price) filter (where key = 'cric') = 300 and sum(price) filter (where key = 'cle_telecommande') = 1200 and sum(price) filter (where key = 'siege_bebe') = 1200 and sum(price) filter (where key = 'chargeur_cable') = 80 from agency_equipment_v));
select pg_temp.ck('seuls les 8 essentiels sont affichés à l''inspection par défaut', (select count(*) = 8 from agency_equipment_v where essential and active));
select pg_temp.try('modifier le prix d''un équipement', $$update agency_equipment set price = 350 where key = 'cric'$$);
select pg_temp.try('un prix négatif est refusé', $$update agency_equipment set price = -1 where key = 'cric'$$, 'price');
create temp table newkey (k text);
grant all on newkey to authenticated;
insert into newkey select public.add_agency_equipment('aaaaaaaa-0000-0000-0000-000000000001', 'Porte-vélo', 400);
select pg_temp.try('un nom trop court est refusé', $$select public.add_agency_equipment('aaaaaaaa-0000-0000-0000-000000000001', 'x', 10)$$, 'label_required');
select pg_temp.ck('l''équipement ajouté apparaît dans l''inspection (nom, sans prix)', (select count(*) = 1 from list_inspection_equipment('aaaaaaaa-0000-0000-0000-000000000001', null) where label = 'Porte-vélo'));
select pg_temp.try('désactiver un équipement', $$update agency_equipment set active = false where key = 'extincteur'$$);
select pg_temp.ck('l''équipement désactivé disparaît de l''inspection', (select count(*) = 0 from list_inspection_equipment('aaaaaaaa-0000-0000-0000-000000000001', null) where key = 'extincteur'));
select pg_temp.try('prix de la clé pour un véhicule précis', $$insert into vehicle_equipment_prices (vehicle_id, agency_id, equipment_key, amount) values ('f1000000-0000-0000-0000-000000000099', 'aaaaaaaa-0000-0000-0000-000000000001', 'cle_telecommande', 2500)$$);
select pg_temp.try('le prix par véhicule est réservé à la clé', $$insert into vehicle_equipment_prices (vehicle_id, agency_id, equipment_key, amount) values ('f1000000-0000-0000-0000-000000000099', 'aaaaaaaa-0000-0000-0000-000000000001', 'cric', 10)$$, 'equipment_key');

-- ----- prix copiés : changer un prix ne change jamais une retenue déjà calculée
reset role;
select pg_temp.mk(12, 0, '{"cric":"present","cle_telecommande":"present"}', '{"cric":"missing","cle_telecommande":"missing"}');
select pg_temp.mk(13, 0, '{"cle_telecommande":"present"}', '{"cle_telecommande":"missing"}');
insert into vehicle_equipment_prices (vehicle_id, agency_id, equipment_key, amount) values ('f1000000-0000-0000-0000-000000000013', 'aaaaaaaa-0000-0000-0000-000000000001', 'cle_telecommande', 2500);
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a1');
select public.compute_deposit_settlement('a1000000-0000-0000-0000-000000000012');
select public.compute_deposit_settlement('a1000000-0000-0000-0000-000000000013');
select pg_temp.ck('prix de l''agence : cric 350 (modifié) et clé 1 200', (select count(*) = 2 and sum(amount) filter (where label = 'cric') = 350 and sum(amount) filter (where basis like 'equipment:cle_telecommande:%') = 1200 from deposit_settlement_lines l join deposit_settlements s on s.id = l.settlement_id where s.rental_id = 'a1000000-0000-0000-0000-000000000012' and kind = 'equipement'));
select pg_temp.ck('prix de la clé propre au véhicule : prioritaire (2 500)', (select amount = 2500 from deposit_settlement_lines l join deposit_settlements s on s.id = l.settlement_id where s.rental_id = 'a1000000-0000-0000-0000-000000000013' and kind = 'equipement'));
update agency_equipment set price = 999 where key = 'cric';
select pg_temp.ck('changer le prix ensuite ne modifie pas la retenue déjà calculée', (select sum(amount) filter (where label = 'cric') = 350 from deposit_settlement_lines l join deposit_settlements s on s.id = l.settlement_id where s.rental_id = 'a1000000-0000-0000-0000-000000000012' and kind = 'equipement'));

-- ----- remettre les valeurs par défaut
select public.reset_agency_equipment('aaaaaaaa-0000-0000-0000-000000000001');
select pg_temp.ck('défaut rétabli : prix, activation, et l''équipement ajouté est désactivé (pas supprimé)', (select price = 300 and active from agency_equipment_v where key = 'cric') and (select price = 250 and active from agency_equipment_v where key = 'extincteur') and (select not active from agency_equipment_v where key = (select k from newkey)));
select pg_temp.ck('défaut rétabli : les prix par véhicule sont retirés', (select count(*) = 0 from vehicle_equipment_prices_v));
update damage_tariff set amount = 1 where family = 'rayure';
select public.reset_damage_prices('aaaaaaaa-0000-0000-0000-000000000001');
select pg_temp.ck('barème des dommages : valeurs par défaut rétablies (30 cases, rayure grave 800 partout)', (select count(*) = 30 and count(*) filter (where family = 'rayure' and severity = 'grave' and amount = 800) = 3 from damage_tariff_v));
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a3');
select pg_temp.try('employé : remettre le barème par défaut est refusé', $$select public.reset_damage_prices('aaaaaaaa-0000-0000-0000-000000000001')$$, 'not_allowed');
select pg_temp.try('employé : remettre les équipements par défaut est refusé', $$select public.reset_agency_equipment('aaaaaaaa-0000-0000-0000-000000000001')$$, 'not_allowed');

reset role;
select case when ok then 'OK  ' else 'FAIL' end as r, name, case when ok then '' else detail end as detail from res order by n;
