-- Tests SQL : une location démarrée AVANT la mise à jour (inspection de départ ANCIENNE) peut toujours faire son retour et être clôturée.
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
insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000000a1', 'ownerA@x.test'), ('00000000-0000-0000-0000-0000000000a3', 'empA@x.test'),
  ('00000000-0000-0000-0000-0000000000b1', 'ownerB@x.test'), ('00000000-0000-0000-0000-0000000000b3', 'empB@x.test');
insert into agencies (id, nom, created_by) values ('aaaaaaaa-0000-0000-0000-000000000001', 'Agence A (nouvelle : retour obligatoire)', '00000000-0000-0000-0000-0000000000a1'),
  ('bbbbbbbb-0000-0000-0000-000000000002', 'Agence B (existante : retour facultatif)', '00000000-0000-0000-0000-0000000000b1');
insert into agency_members (agency_id, user_id, role, nom_complet) values
  ('aaaaaaaa-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000a1', 'owner', 'Owner A'),
  ('aaaaaaaa-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000a3', 'employee', 'Employé A'),
  ('bbbbbbbb-0000-0000-0000-000000000002', '00000000-0000-0000-0000-0000000000b1', 'owner', 'Owner B'),
  ('bbbbbbbb-0000-0000-0000-000000000002', '00000000-0000-0000-0000-0000000000b3', 'employee', 'Employé B');
-- Agence B : réglages d'une agence existante (comportement d'avant) ; l'agence A n'a aucune ligne = nouvelle agence (retour obligatoire).
insert into agency_departure_policies (agency_id, inspection_depart_mode, inspection_retour_mode, employees_can_collect) values ('bbbbbbbb-0000-0000-0000-000000000002', 'facultative', 'facultative', true);
insert into customers (id, agency_id, nom_complet, telephone) values ('c1000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'Client A', '0661000001'), ('c2000000-0000-0000-0000-000000000002', 'bbbbbbbb-0000-0000-0000-000000000002', 'Client B', '0661000002');
insert into vehicles (id, agency_id, immatriculation, marque, modele, prix_jour) values
  ('f1000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', '1-A-1', 'Dacia', 'Logan', 300),
  ('f1000000-0000-0000-0000-000000000011', 'aaaaaaaa-0000-0000-0000-000000000001', '11-A-1', 'Dacia', 'Sandero', 300),
  ('f2000000-0000-0000-0000-000000000002', 'bbbbbbbb-0000-0000-0000-000000000002', '2-B-2', 'Renault', 'Clio', 300);
-- Comme en vrai : une voiture partie en location a le statut « en_location » (le test d'avant la laissait « disponible » et ne voyait pas le verrou).
update vehicles set statut = 'en_location' where id in ('f1000000-0000-0000-0000-000000000001', 'f1000000-0000-0000-0000-000000000011', 'f2000000-0000-0000-0000-000000000002');
-- Trois locations EN COURS, parties avec l'ancienne inspection (version 1, 8 photos dans l'ancienne table), contrat en cours.
insert into rentals (id, agency_id, vehicle_id, customer_id, statut, date_debut_prevue, date_fin_prevue, km_depart, carburant_depart) values
  ('a1000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'f1000000-0000-0000-0000-000000000001', 'c1000000-0000-0000-0000-000000000001', 'en_cours', now() - interval '5 days', now() + interval '1 day', 1000, 100),
  ('a1000000-0000-0000-0000-000000000011', 'aaaaaaaa-0000-0000-0000-000000000001', 'f1000000-0000-0000-0000-000000000011', 'c1000000-0000-0000-0000-000000000001', 'en_cours', now() - interval '5 days', now() + interval '1 day', 1000, 100),
  ('a2000000-0000-0000-0000-000000000002', 'bbbbbbbb-0000-0000-0000-000000000002', 'f2000000-0000-0000-0000-000000000002', 'c2000000-0000-0000-0000-000000000002', 'en_cours', now() - interval '5 days', now() + interval '1 day', 2000, 100);
insert into deposits (rental_id, agency_id, montant_bloque) values
  ('a1000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 2000), ('a2000000-0000-0000-0000-000000000002', 'bbbbbbbb-0000-0000-0000-000000000002', 2000);
insert into inspections (id, agency_id, rental_id, vehicle_id, type, statut) values
  ('11000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'a1000000-0000-0000-0000-000000000001', 'f1000000-0000-0000-0000-000000000001', 'depart', 'terminee'),
  ('11000000-0000-0000-0000-000000000011', 'aaaaaaaa-0000-0000-0000-000000000001', 'a1000000-0000-0000-0000-000000000011', 'f1000000-0000-0000-0000-000000000011', 'depart', 'terminee'),
  ('11000000-0000-0000-0000-000000000002', 'bbbbbbbb-0000-0000-0000-000000000002', 'a2000000-0000-0000-0000-000000000002', 'f2000000-0000-0000-0000-000000000002', 'depart', 'terminee');
insert into contracts (id, agency_id, rental_id, statut, customer_nom, vehicle_immatriculation, vehicle_marque, vehicle_modele, date_debut_prevue, date_fin_prevue) values
  ('c0000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'a1000000-0000-0000-0000-000000000001', 'en_cours', 'Client A', '1-A-1', 'Dacia', 'Logan', now() - interval '5 days', now() + interval '1 day'),
  ('c0000000-0000-0000-0000-000000000011', 'aaaaaaaa-0000-0000-0000-000000000001', 'a1000000-0000-0000-0000-000000000011', 'en_cours', 'Client A', '11-A-1', 'Dacia', 'Sandero', now() - interval '5 days', now() + interval '1 day'),
  ('c0000000-0000-0000-0000-000000000002', 'bbbbbbbb-0000-0000-0000-000000000002', 'a2000000-0000-0000-0000-000000000002', 'en_cours', 'Client B', '2-B-2', 'Renault', 'Clio', now() - interval '5 days', now() + interval '1 day');
insert into inspection_photos (inspection_id, agency_id, angle, url)
select i.id, i.agency_id, a::photo_angle, 'x/' || a || '.jpg' from inspections i, unnest(array['avant', 'arriere', 'lateral_gauche', 'lateral_droit', 'avant_gauche', 'avant_droit', 'arriere_gauche', 'arriere_droit']) a where i.type = 'depart';
set session_replication_role = origin;

select pg_temp.ck('ces locations n''ont AUCUNE inspection de la nouvelle version (version 1)', (select count(*) = 3 and bool_and(version = 1) from inspections where type = 'depart'));

set role authenticated;
-- ----- agence A (nouvelle : retour OBLIGATOIRE) : l'ancien parcours de retour (ancienne inspection + 8 photos) suffit
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a3');
select pg_temp.try('retour obligatoire : sans aucune inspection de retour, la clôture est refusée', $$update rentals set statut = 'terminee' where id = 'a1000000-0000-0000-0000-000000000011'$$, 'return_inspection_required');
select pg_temp.try('retour obligatoire : l''ancienne app ne peut pas « ignorer » l''inspection de retour', $$insert into inspections (agency_id, rental_id, vehicle_id, type, statut, skipped) values ('aaaaaaaa-0000-0000-0000-000000000001', 'a1000000-0000-0000-0000-000000000011', 'f1000000-0000-0000-0000-000000000011', 'retour', 'terminee', true)$$, 'inspection_skip_not_allowed');
select pg_temp.try('ancien parcours : l''employé crée l''inspection de retour (ancienne version)', $$insert into inspections (id, agency_id, rental_id, vehicle_id, type, employee_id) values ('11000000-0000-0000-0000-000000000003', 'aaaaaaaa-0000-0000-0000-000000000001', 'a1000000-0000-0000-0000-000000000001', 'f1000000-0000-0000-0000-000000000001', 'retour', '00000000-0000-0000-0000-0000000000a3')$$);
select pg_temp.try('ancien parcours : envoi des photos (ancien upsert sur inspection_id, angle)', $$insert into inspection_photos (inspection_id, agency_id, angle, url) select '11000000-0000-0000-0000-000000000003', 'aaaaaaaa-0000-0000-0000-000000000001', a::public.photo_angle, 'r/' || a || '.jpg' from unnest(array['avant', 'arriere', 'lateral_gauche', 'lateral_droit', 'avant_gauche', 'avant_droit', 'arriere_gauche', 'arriere_droit']) a on conflict (inspection_id, angle) do update set url = excluded.url$$);
select pg_temp.try('ancien parcours : dommage relevé à la main', $$insert into damages (inspection_id, agency_id, zone, type, gravite) values ('11000000-0000-0000-0000-000000000003', 'aaaaaaaa-0000-0000-0000-000000000001', 'capot', 'rayure', 'leger')$$);
select pg_temp.try('ancien parcours : inspection de retour terminée', $$update inspections set statut = 'terminee', kilometrage = 1800 where id = '11000000-0000-0000-0000-000000000003'$$);
select pg_temp.try('ancien parcours : clôture par la fonction existante (complete_rental_with_contract)', $$select public.complete_rental_with_contract(p_rental_id => 'a1000000-0000-0000-0000-000000000001', p_contract_id => 'c0000000-0000-0000-0000-000000000001', p_km_retour => 1800, p_carburant_retour => 50, p_etat_retour => 'bon', p_accessoires_retour => '[]'::jsonb, p_observations_retour => null, p_retard_minutes => 0, p_frais_retard_propose => 0, p_frais_carburant_propose => 0, p_frais_justification => null, p_appliquer_frais => false)$$);
select pg_temp.ck('la voiture « en location » change de statut sans être bloquée par le verrou (bug vehicle_status_locked) : « disponible » car l''inspection de retour est faite', (select statut::text = 'disponible' from vehicles where id = 'f1000000-0000-0000-0000-000000000001'));
select pg_temp.ck('la location est clôturée', (select statut::text = 'terminee' from rentals_v where id = 'a1000000-0000-0000-0000-000000000001'));
select pg_temp.ck('ancien parcours : l''employé ne voit pas la retenue du nouveau système', (select count(*) = 0 from deposit_settlements));

-- ----- agence B (existante : retour FACULTATIF) : comportement d'avant, retenue manuelle sur la caution
select pg_temp.as_user('00000000-0000-0000-0000-0000000000b3');
select pg_temp.try('retour facultatif : clôture sans inspection de retour (comme avant)', $$select public.complete_rental_with_contract(p_rental_id => 'a2000000-0000-0000-0000-000000000002', p_contract_id => 'c0000000-0000-0000-0000-000000000002', p_km_retour => 2500, p_carburant_retour => 80, p_etat_retour => 'moyen', p_accessoires_retour => '[]'::jsonb, p_observations_retour => 'ok', p_retard_minutes => 30, p_frais_retard_propose => 0, p_frais_carburant_propose => 0, p_frais_justification => null, p_appliquer_frais => false)$$);
select pg_temp.try('retenue manuelle : la caution d''une agence existante se règle comme avant (employés autorisés)', $$reset role; update deposits set montant_retenu = 300, montant_restitue = 1700, statut = 'partiellement_retenue' where rental_id = 'a2000000-0000-0000-0000-000000000002'; set role authenticated$$);
-- Vérification faite hors utilisateur : l'employé, sans le droit de voir les montants, ne les relit plus (0127).
reset role;
select pg_temp.ck('retenue manuelle enregistrée', (select montant_retenu = 300 and montant_restitue = 1700 from deposits where rental_id = 'a2000000-0000-0000-0000-000000000002'));
set role authenticated;

-- ----- agence A : le propriétaire règle la caution à la main (ancien formulaire)
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a1');
select pg_temp.try('retenue manuelle du propriétaire (agence nouvelle)', $$reset role; update deposits set montant_retenu = 500, montant_restitue = 1500, statut = 'partiellement_retenue' where rental_id = 'a1000000-0000-0000-0000-000000000001'; set role authenticated$$);
select pg_temp.ck('retenue manuelle du propriétaire enregistrée', (select montant_retenu = 500 and montant_restitue = 1500 from deposits_v where rental_id = 'a1000000-0000-0000-0000-000000000001'));

reset role;
select case when ok then 'OK  ' else 'FAIL' end as r, name, case when ok then '' else detail end as detail from res order by n;
