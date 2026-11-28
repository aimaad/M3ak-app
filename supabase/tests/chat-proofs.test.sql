-- Chat avec preuves et disponibilités (migration 0109) : historique d'un dommage (responsable, photos avant/après, signatures, retenue), jamais deviné ;
-- une autre agence ne reçoit rien ; l'employé ne voit les montants de retenue que si le réglage est activé ; disponibilité d'une voiture avec prochain créneau.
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
insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000000a1', 'owner@x.test'), ('00000000-0000-0000-0000-0000000000a3', 'emp@x.test'), ('00000000-0000-0000-0000-0000000000b1', 'ownerb@x.test');
insert into agencies (id, nom, ville, created_by) values ('aaaaaaaa-0000-0000-0000-000000000001', 'Agence A', 'Casablanca', '00000000-0000-0000-0000-0000000000a1'), ('bbbbbbbb-0000-0000-0000-000000000002', 'Agence B', 'Rabat', '00000000-0000-0000-0000-0000000000b1');
insert into agency_members (agency_id, user_id, role, nom_complet, prenom, nom) values
  ('aaaaaaaa-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000a1', 'owner', 'Karim Alaoui', 'Karim', 'Alaoui'),
  ('aaaaaaaa-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000a3', 'employee', 'Ahmed Bennani', 'Ahmed', 'Bennani'),
  ('bbbbbbbb-0000-0000-0000-000000000002', '00000000-0000-0000-0000-0000000000b1', 'owner', 'Owner B', 'Omar', 'Tazi');
insert into customers (id, agency_id, nom_complet, telephone) values ('c1000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'Client Un', '0661000001'), ('c1000000-0000-0000-0000-000000000002', 'aaaaaaaa-0000-0000-0000-000000000001', 'Client Deux', '0661000002');
insert into vehicles (id, agency_id, immatriculation, marque, modele, prix_jour, categorie, statut) values
  ('f1000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', '5002-B-14', 'Dacia', 'Sandero', 300, 'economique', 'disponible'),
  ('f1000000-0000-0000-0000-000000000002', 'aaaaaaaa-0000-0000-0000-000000000001', '5003-B-14', 'Renault', 'Clio', 300, 'economique', 'maintenance'),
  ('f1000000-0000-0000-0000-000000000003', 'aaaaaaaa-0000-0000-0000-000000000001', '5004-B-14', 'Peugeot', '208', 300, 'economique', 'disponible');
-- Sandero : R1 (retour avec dommage, départ signé), R2 (départ SAUTÉ, retour avec dommage), R3 (départ avec dommage déjà présent)
insert into rentals (id, agency_id, vehicle_id, customer_id, statut, date_debut_prevue, date_fin_prevue, numero) values
  ('a1000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'f1000000-0000-0000-0000-000000000001', 'c1000000-0000-0000-0000-000000000001', 'terminee', now() - interval '60 days', now() - interval '55 days', 'R-0001'),
  ('a1000000-0000-0000-0000-000000000002', 'aaaaaaaa-0000-0000-0000-000000000001', 'f1000000-0000-0000-0000-000000000001', 'c1000000-0000-0000-0000-000000000002', 'terminee', now() - interval '40 days', now() - interval '35 days', 'R-0002'),
  ('a1000000-0000-0000-0000-000000000003', 'aaaaaaaa-0000-0000-0000-000000000001', 'f1000000-0000-0000-0000-000000000001', 'c1000000-0000-0000-0000-000000000001', 'terminee', now() - interval '20 days', now() - interval '15 days', 'R-0003');
insert into inspections (id, agency_id, rental_id, vehicle_id, type, version, etat, statut, date_inspection, finished_at, signature_path, signed_at, latitude, longitude, skipped) values
  ('12000000-0000-0000-0000-000000000000', 'aaaaaaaa-0000-0000-0000-000000000001', null, 'f1000000-0000-0000-0000-000000000001', 'reference', 2, 'analysee', 'terminee', now() - interval '90 days', now() - interval '90 days', null, null, null, null, false),
  ('12000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'a1000000-0000-0000-0000-000000000001', 'f1000000-0000-0000-0000-000000000001', 'depart', 2, 'signee', 'terminee', now() - interval '60 days', now() - interval '60 days', 'aaaaaaaa-0000-0000-0000-000000000001/s/d1.json', now() - interval '60 days', 33.5, -7.6, false),
  ('12000000-0000-0000-0000-000000000002', 'aaaaaaaa-0000-0000-0000-000000000001', 'a1000000-0000-0000-0000-000000000001', 'f1000000-0000-0000-0000-000000000001', 'retour', 2, 'analysee', 'terminee', now() - interval '55 days', now() - interval '55 days', null, null, 33.5, -7.6, false),
  ('12000000-0000-0000-0000-000000000003', 'aaaaaaaa-0000-0000-0000-000000000001', 'a1000000-0000-0000-0000-000000000002', 'f1000000-0000-0000-0000-000000000001', 'depart', 2, 'analysee', 'terminee', now() - interval '40 days', now() - interval '40 days', null, null, null, null, true),
  ('12000000-0000-0000-0000-000000000004', 'aaaaaaaa-0000-0000-0000-000000000001', 'a1000000-0000-0000-0000-000000000002', 'f1000000-0000-0000-0000-000000000001', 'retour', 2, 'analysee', 'terminee', now() - interval '35 days', now() - interval '35 days', null, null, 33.5, -7.6, false),
  ('12000000-0000-0000-0000-000000000005', 'aaaaaaaa-0000-0000-0000-000000000001', 'a1000000-0000-0000-0000-000000000003', 'f1000000-0000-0000-0000-000000000001', 'depart', 2, 'signee', 'terminee', now() - interval '20 days', now() - interval '20 days', 'aaaaaaaa-0000-0000-0000-000000000001/s/d3.json', now() - interval '20 days', 33.5, -7.6, false);
insert into inspection_v2_photos (id, inspection_id, agency_id, angle, kind, seq, url, sha256, server_time)
  select ('b0000000-0000-0000-0000-0000000000' || lpad(i::text, 2, '0') || '')::uuid, ('12000000-0000-0000-0000-00000000000' || ((i - 1) / 2))::uuid, 'aaaaaaaa-0000-0000-0000-000000000001',
         case when i % 2 = 1 then 'arriere_droit' else 'avant_gauche' end, 'face', 1 + (i % 2), 'aaaaaaaa-0000-0000-0000-000000000001/x/' || i || '.jpg', md5(i::text) || md5(i::text), now() - interval '30 days' - i * interval '1 day'
    from generate_series(1, 12) i;
-- Dommages : 1 (retour R1, bonne attribution), 2 (retour R2, départ sauté), 3 (vu au départ R3 : agence), 0 (vu à l'inspection de référence : rien avant)
insert into vehicle_damages (id, agency_id, vehicle_id, zone, type, gravite, source, first_seen_inspection_id, attribution, attributed_rental_id, after_inspection_id, after_photo_id, confirmed_by, confirmed_at) values
  ('d1000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'f1000000-0000-0000-0000-000000000001', 'portiere_arriere_droit', 'rayure', 'modere', 'inspection', '12000000-0000-0000-0000-000000000002', 'location', 'a1000000-0000-0000-0000-000000000001', '12000000-0000-0000-0000-000000000002', 'b0000000-0000-0000-0000-000000000003', '00000000-0000-0000-0000-0000000000a3', now() - interval '55 days'),
  ('d1000000-0000-0000-0000-000000000002', 'aaaaaaaa-0000-0000-0000-000000000001', 'f1000000-0000-0000-0000-000000000001', 'pare_chocs_avant', 'bosse', 'grave', 'inspection', '12000000-0000-0000-0000-000000000004', 'location', 'a1000000-0000-0000-0000-000000000002', '12000000-0000-0000-0000-000000000004', null, '00000000-0000-0000-0000-0000000000a3', now() - interval '35 days'),
  ('d1000000-0000-0000-0000-000000000003', 'aaaaaaaa-0000-0000-0000-000000000001', 'f1000000-0000-0000-0000-000000000001', 'retroviseur_gauche', 'fissure', 'leger', 'inspection', '12000000-0000-0000-0000-000000000005', 'agence', null, '12000000-0000-0000-0000-000000000005', null, '00000000-0000-0000-0000-0000000000a3', now() - interval '20 days'),
  ('d1000000-0000-0000-0000-000000000000', 'aaaaaaaa-0000-0000-0000-000000000001', 'f1000000-0000-0000-0000-000000000001', 'toit', 'bosse', 'leger', 'inspection', '12000000-0000-0000-0000-000000000000', 'agence', null, '12000000-0000-0000-0000-000000000000', null, '00000000-0000-0000-0000-0000000000a1', now() - interval '90 days');
insert into inspection_findings (id, inspection_id, agency_id, zone, type, gravite, confidence, decision, vehicle_damage_id, photo_id) values
  ('f0000000-0000-0000-0000-000000000001', '12000000-0000-0000-0000-000000000002', 'aaaaaaaa-0000-0000-0000-000000000001', 'portiere_arriere_droit', 'rayure', 'modere', 0.9, 'confirme', 'd1000000-0000-0000-0000-000000000001', 'b0000000-0000-0000-0000-000000000003');
insert into deposits (id, rental_id, agency_id, montant_bloque) values ('d0000000-0000-0000-0000-000000000001', 'a1000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 2000);
insert into deposit_settlements (id, agency_id, rental_id, deposit_id, total_retained, total_returned, amount_due, validated_by, validated_at, client_signed_at)
  values ('5e000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'a1000000-0000-0000-0000-000000000001', 'd0000000-0000-0000-0000-000000000001', 450, 1550, 0, '00000000-0000-0000-0000-0000000000a1', now() - interval '54 days', now() - interval '54 days');
insert into deposit_settlement_lines (id, settlement_id, agency_id, kind, label, basis, finding_id, amount, adjusted_from, adjust_reason, adjusted_at) values
  ('1e000000-0000-0000-0000-000000000001', '5e000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'dommage', 'Rayure portière arrière droite', 'tariff:secret-base', 'f0000000-0000-0000-0000-000000000001', 450, 600, 'Client a payé une partie', now() - interval '54 days');
-- Disponibilité : Sandero réservée dans 10 à 15 jours (accessoire siège bébé : stock 1) ; Peugeot 208 en retard
insert into rentals (id, agency_id, vehicle_id, customer_id, statut, date_debut_prevue, date_fin_prevue, numero) values
  ('a1000000-0000-0000-0000-000000000010', 'aaaaaaaa-0000-0000-0000-000000000001', 'f1000000-0000-0000-0000-000000000001', 'c1000000-0000-0000-0000-000000000002', 'confirmee', date_trunc('day', now()) + interval '10 days', date_trunc('day', now()) + interval '15 days', 'R-0010'),
  ('a1000000-0000-0000-0000-000000000011', 'aaaaaaaa-0000-0000-0000-000000000001', 'f1000000-0000-0000-0000-000000000003', 'c1000000-0000-0000-0000-000000000001', 'en_cours', now() - interval '5 days', now() - interval '1 day', 'R-0011');
set session_replication_role = origin;
select public.seed_agency_equipment('aaaaaaaa-0000-0000-0000-000000000001');
update agency_equipment set rentable = true, stock = 1 where agency_id = 'aaaaaaaa-0000-0000-0000-000000000001' and key = (select key from agency_equipment where agency_id = 'aaaaaaaa-0000-0000-0000-000000000001' and active order by sort limit 1);
create temp table acc as select key from agency_equipment where agency_id = 'aaaaaaaa-0000-0000-0000-000000000001' and active order by sort limit 1;
grant select on acc to authenticated;
set session_replication_role = replica;
insert into rental_accessories (agency_id, rental_id, equipment_key, quantity, unit_price, days, line_total) select 'aaaaaaaa-0000-0000-0000-000000000001', 'a1000000-0000-0000-0000-000000000010', key, 1, 10, 5, 50 from acc;
set session_replication_role = origin;
insert into agency_departure_policies (agency_id) values ('aaaaaaaa-0000-0000-0000-000000000001') on conflict do nothing;

set role authenticated;
-- ===== 1. Le propriétaire : responsable, photos avant/après, signatures, qui a confirmé, retenue avec ses modifications
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a1');
create temp table h as select jsonb_array_elements(public.chat_tool_damage_history('5002', null)) as j;
grant select on h to authenticated;
select pg_temp.ck('historique : 4 dommages de la Sandero', (select count(*) = 4 from h));
select pg_temp.ck('dommage imputé à la location : client et numéro', (select j -> 'responsible' ->> 'customer' = 'Client Un' and j -> 'responsible' ->> 'rental_number' = 'R-0001' and j ->> 'attribution' = 'location' from h where j ->> 'damage_id' = 'd1000000-0000-0000-0000-000000000001'));
select pg_temp.ck('photos AVANT : celles du départ (dernière inspection où le dommage était absent), avec heure du serveur', (select (j -> 'before' ->> 'inspection_id') = '12000000-0000-0000-0000-000000000001' and jsonb_array_length(j -> 'before' -> 'photos') > 0 and j -> 'before' -> 'photos' -> 0 ->> 'server_time' is not null from h where j ->> 'damage_id' = 'd1000000-0000-0000-0000-000000000001'));
select pg_temp.ck('photo la plus proche de la zone d''abord (arrière droit)', (select j -> 'before' -> 'photos' -> 0 ->> 'angle' = 'arriere_droit' from h where j ->> 'damage_id' = 'd1000000-0000-0000-0000-000000000001'));
select pg_temp.ck('photos APRÈS : celle du retour', (select jsonb_array_length(j -> 'after' -> 'photos') >= 1 and (j -> 'after' ->> 'inspection_id') = '12000000-0000-0000-0000-000000000002' from h where j ->> 'damage_id' = 'd1000000-0000-0000-0000-000000000001'));
select pg_temp.ck('signature du départ et position indiquées', (select (j -> 'before' ->> 'signed')::boolean and (j -> 'before' ->> 'has_position')::boolean from h where j ->> 'damage_id' = 'd1000000-0000-0000-0000-000000000001'));
select pg_temp.ck('qui a confirmé', (select j ->> 'confirmed_by' = 'Ahmed Bennani' from h where j ->> 'damage_id' = 'd1000000-0000-0000-0000-000000000001'));
select pg_temp.ck('retenue : montant, montant d''origine et raison', (select (j -> 'retenue' -> 0 ->> 'amount')::numeric = 450 and (j -> 'retenue' -> 0 ->> 'adjusted_from')::numeric = 600 and j -> 'retenue' -> 0 ->> 'adjust_reason' = 'Client a payé une partie' from h where j ->> 'damage_id' = 'd1000000-0000-0000-0000-000000000001'));
select pg_temp.ck('retenue : jamais la base de calcul ni le barème', (select position('secret-base' in j::text) = 0 and position('basis' in j::text) = 0 from h where j ->> 'damage_id' = 'd1000000-0000-0000-0000-000000000001'));
select pg_temp.ck('retenue validée et signée par le client', (select j -> 'settlement' ->> 'validated_at' is not null and j -> 'settlement' ->> 'client_signed_at' is not null from h where j ->> 'damage_id' = 'd1000000-0000-0000-0000-000000000001'));
-- ===== 2. Le chat ne devine jamais
select pg_temp.ck('départ sauté : « attribution incertaine », aucun client désigné comme responsable', (select j ->> 'attribution' = 'incertaine' and j -> 'responsible' ->> 'type' = 'unknown' and j -> 'responsible' ->> 'customer' is null and j -> 'responsible' ->> 'reason' = 'departure_skipped' from h where j ->> 'damage_id' = 'd1000000-0000-0000-0000-000000000002'));
select pg_temp.ck('dommage vu à un départ (entre deux locations) : attribué à l''agence', (select j ->> 'attribution' = 'agence' and j -> 'responsible' ->> 'type' = 'agency' from h where j ->> 'damage_id' = 'd1000000-0000-0000-0000-000000000003'));
select pg_temp.ck('aucune inspection avant le dommage : le dit (before_missing)', (select (j ->> 'before_missing')::boolean and j -> 'before' = 'null'::jsonb from h where j ->> 'damage_id' = 'd1000000-0000-0000-0000-000000000000'));
select pg_temp.ck('dommage sans retenue : pas de lignes inventées', (select j -> 'retenue' = 'null'::jsonb or j -> 'retenue' = '[]'::jsonb from h where j ->> 'damage_id' = 'd1000000-0000-0000-0000-000000000003'));
select pg_temp.ck('filtre par zone en langage courant (« portière arrière droite »)', (select jsonb_array_length(public.chat_tool_damage_history('Sandero', 'portière arrière droite')) = 1));
-- ===== 3. Montants : l'employé suit le réglage « Les employés peuvent valider la retenue »
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a3');
select pg_temp.ck('employé, réglage activé (par défaut) : voit la retenue', (select (public.chat_tool_damage_history('5002', 'portiere arriere droit') -> 0 -> 'retenue' -> 0 ->> 'amount')::numeric = 450));
reset role;
update agency_departure_policies set employees_can_validate_retenue = false where agency_id = 'aaaaaaaa-0000-0000-0000-000000000001';
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a3');
select pg_temp.ck('employé, réglage désactivé : aucun montant de retenue', (select (public.chat_tool_damage_history('5002', 'portiere arriere droit') -> 0 ->> 'retenue_visible')::boolean = false and public.chat_tool_damage_history('5002', 'portiere arriere droit') -> 0 -> 'retenue' = 'null'::jsonb and position('450' in public.chat_tool_damage_history('5002', null)::text) = 0));
select pg_temp.ck('employé : jamais de prix de location dans l''historique', (select position('prix' in public.chat_tool_damage_history('5002', null)::text) = 0 and position('remise' in public.chat_tool_damage_history('5002', null)::text) = 0));
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a1');
select pg_temp.ck('le propriétaire voit toujours la retenue', (select (public.chat_tool_damage_history('5002', 'portiere arriere droit') -> 0 -> 'retenue' -> 0 ->> 'amount')::numeric = 450));
-- ===== 4. Une autre agence ne reçoit rien
select pg_temp.as_user('00000000-0000-0000-0000-0000000000b1');
select pg_temp.ck('autre agence : aucun dommage', (select public.chat_tool_damage_history('5002', null) = '[]'::jsonb and public.chat_tool_damage_history('Sandero', 'portiere') = '[]'::jsonb));
select pg_temp.ck('autre agence : aucune disponibilité', (select public.chat_tool_vehicle_availability('5002', now(), now() + interval '2 days', null) = '[]'::jsonb));
select pg_temp.ck('autre agence : vehicle_availability_info ne renvoie rien sur une voiture qui n''est pas à elle', (select public.vehicle_availability_info('f1000000-0000-0000-0000-000000000001', now(), now() + interval '1 day') is null));
-- ===== 4 bis. Un utilisateur membre de deux agences : l'agence de la session limite le résultat
reset role;
insert into agency_members (agency_id, user_id, role, nom_complet) values ('bbbbbbbb-0000-0000-0000-000000000002', '00000000-0000-0000-0000-0000000000a1', 'employee', 'Karim chez B');
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a1');
select pg_temp.ck('membre des deux agences : avec l''agence B de la session, rien de l''agence A', (select public.chat_tool_damage_history('5002', null, 'bbbbbbbb-0000-0000-0000-000000000002') = '[]'::jsonb and public.chat_tool_vehicle_availability('5002', now(), now() + interval '1 day', null, 'bbbbbbbb-0000-0000-0000-000000000002') = '[]'::jsonb));
select pg_temp.ck('membre des deux agences : avec l''agence A de la session, ses données', (select jsonb_array_length(public.chat_tool_damage_history('5002', null, 'aaaaaaaa-0000-0000-0000-000000000001')) = 4));
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a3');
-- ===== 5. Disponibilité
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a3');
create temp table a as select public.vehicle_availability_info('f1000000-0000-0000-0000-000000000001', date_trunc('day', now()) + interval '12 days', date_trunc('day', now()) + interval '14 days') as j;
grant select on a to authenticated;
select pg_temp.ck('voiture louée : pas libre, location, client et date de fin', (select not (j ->> 'free')::boolean and j -> 'blockers' -> 0 ->> 'kind' = 'rental' and j -> 'blockers' -> 0 ->> 'customer' = 'Client Deux' and (j -> 'blockers' -> 0 ->> 'until')::timestamptz = date_trunc('day', now()) + interval '15 days' from a));
select pg_temp.ck('prochain créneau de même durée (2 jours) juste après la fin de la location', (select (j ->> 'next_slot_start')::timestamptz = date_trunc('day', now()) + interval '15 days' and (j ->> 'next_slot_end')::timestamptz = date_trunc('day', now()) + interval '17 days' from a));
select pg_temp.ck('période libre : libre, sans blocage', (select (x ->> 'free')::boolean and jsonb_array_length(x -> 'blockers') = 0 from (select public.vehicle_availability_info('f1000000-0000-0000-0000-000000000001', date_trunc('day', now()) + interval '20 days', date_trunc('day', now()) + interval '22 days') x) s));
select pg_temp.ck('en maintenance : bloquée, pas de créneau proposé', (select (x ->> 'free')::boolean = false and x -> 'blockers' -> 0 ->> 'kind' = 'maintenance' and x -> 'next_slot_start' = 'null'::jsonb from (select public.vehicle_availability_info('f1000000-0000-0000-0000-000000000002', now() + interval '1 day', now() + interval '3 days') x) s));
select pg_temp.ck('retour en retard : bloque, avec le retour attendu', (select x -> 'blockers' -> 0 ->> 'kind' = 'late_return' and (x ->> 'next_slot_start')::timestamptz >= now() + interval '23 hours' from (select public.vehicle_availability_info('f1000000-0000-0000-0000-000000000003', now() + interval '2 hours', now() + interval '2 days') x) s));
select pg_temp.ck('accessoire : stock pris par une autre location, le créneau suivant en tient compte', (select jsonb_array_length(x -> 'accessories_short') = 1 and (x ->> 'next_slot_start')::timestamptz = date_trunc('day', now()) + interval '15 days' from (select public.vehicle_availability_info('f1000000-0000-0000-0000-000000000003', date_trunc('day', now()) + interval '11 days', date_trunc('day', now()) + interval '13 days', (select jsonb_build_array(jsonb_build_object('key', key, 'quantity', 1)) from acc)) x) s));
select pg_temp.ck('outil du chat : la Sandero 5002 du jour 12 au jour 14 : pas libre', (select not (public.chat_tool_vehicle_availability('5002', date_trunc('day', now()) + interval '12 days', date_trunc('day', now()) + interval '14 days', null) -> 0 ->> 'free')::boolean));
select pg_temp.ck('outil du chat : aucun montant dans la disponibilité', (select position('prix' in public.chat_tool_vehicle_availability('5002', now(), now() + interval '2 days', null)::text) = 0));
select pg_temp.try('période incohérente refusée', $$select public.vehicle_availability_info('f1000000-0000-0000-0000-000000000001', now(), now() - interval '1 day')$$, 'invalid_period');
select pg_temp.ck('anonyme : pas d''accès', (select not has_function_privilege('anon', 'public.chat_tool_damage_history(text,text,uuid)', 'execute') and not has_function_privilege('anon', 'public.vehicle_availability_info(uuid,timestamptz,timestamptz,jsonb,uuid)', 'execute') and not has_function_privilege('anon', 'public.chat_tool_vehicle_availability(text,timestamptz,timestamptz,text,uuid)', 'execute')));

-- ===== 6. Réservation « à réaffecter » : signalée dans la disponibilité
reset role;
update rentals set reassign_reason = 'late_return', reassign_since = now() where id = 'a1000000-0000-0000-0000-000000000010';
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a3');
select pg_temp.ck('réservation à réaffecter : signalée (to_reassign) dans ce qui bloque la voiture', (select (public.vehicle_availability_info('f1000000-0000-0000-0000-000000000001', date_trunc('day', now()) + interval '12 days', date_trunc('day', now()) + interval '14 days') -> 'blockers' -> 0 ->> 'to_reassign')::boolean));

reset role;
select case when ok then 'OK  ' else 'FAIL' end as r, name, case when ok then '' else detail end as detail from res order by n;
