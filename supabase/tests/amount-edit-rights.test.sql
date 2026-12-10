-- Tests SQL : droit « Modifier les montants » côté serveur (migration 0130) : écritures directes refusées, fonctions serveur, historique.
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
create function pg_temp.setp(role_ text, see boolean, edit boolean) returns void language plpgsql as $$
begin
  if role_ = 'manager' then update agency_departure_policies set managers_can_see_amounts = see, managers_can_edit_amounts = edit where agency_id = 'aaaaaaaa-0000-0000-0000-000000000001';
  else update agency_departure_policies set employees_can_see_amounts = see, employees_can_edit_amounts = edit where agency_id = 'aaaaaaaa-0000-0000-0000-000000000001'; end if;
end $$;
grant execute on function pg_temp.setp(text, boolean, boolean) to authenticated;
create function pg_temp.reset_rental() returns void language plpgsql as $$
begin
  perform set_config('m3ak.system', '1', true);
  update rentals set frais_supplementaires = 0, remise_montant = 0, frais_libelle = null, remise_libelle = null where id = 'a1000000-0000-0000-0000-000000000001';
end $$;

-- ===== Propriétaire : jamais bloqué, même si tous les réglages sont coupés =====
select pg_temp.setp('manager', false, false);
select pg_temp.setp('employee', false, false);
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a1');
select pg_temp.try('propriétaire : set_rental_adjustments OK', $$select set_rental_adjustments('a1000000-0000-0000-0000-000000000001', 50, 'Siège', 100, 'Fidélité')$$);
select pg_temp.try('propriétaire : prix du véhicule modifiable', $$update vehicles set prix_jour = 320 where id = 'f1000000-0000-0000-0000-000000000001'$$);
select pg_temp.try('propriétaire : écriture directe de prix_total refusée pour tous (colonne retirée)', $$update rentals set prix_total = 1 where id = 'a1000000-0000-0000-0000-000000000001'$$, 'permission denied');
select pg_temp.try('propriétaire : écriture directe du montant d''un paiement refusée', $$update payments set montant = 1$$, 'permission denied');
select pg_temp.try('propriétaire : écriture directe de la caution refusée', $$update deposits set montant_retenu = 1$$, 'permission denied');
select pg_temp.try('propriétaire : dates modifiables en direct (colonne non monétaire)', $$update rentals set date_fin_prevue = date_fin_prevue where id = 'a1000000-0000-0000-0000-000000000001'$$);
reset role;
select pg_temp.ck('propriétaire : le prix a été recalculé par le serveur (1200+100+50−100 = 1250)', (select prix_total = 1250 from rentals where id = 'a1000000-0000-0000-0000-000000000001'));
select pg_temp.ck('historique : rental_price_changed écrit avec ancien/nouveau prix et heure serveur',
  exists (select 1 from agency_audit_log where action = 'rental_price_changed' and (details ->> 'prix_total_old')::numeric = 1300 and (details ->> 'prix_total_new')::numeric = 1250 and details ? 'changed_at'));
select pg_temp.ck('historique : changement de prix du véhicule noté (300 → 320)',
  exists (select 1 from agency_audit_log where action = 'amount_changed' and details -> 'changes' -> 'prix_jour' = '[300, 320]'::jsonb));
select pg_temp.reset_rental();

-- ===== Responsable / employé : chaque combinaison =====

-- ----- manager voit=non modifie=non
select pg_temp.setp('manager', false, false);
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-0000000000b1');
select pg_temp.try('manager voit=non modifie=non : remise/frais par fonction serveur refusé (amounts_edit_not_allowed)', $$select set_rental_adjustments('a1000000-0000-0000-0000-000000000001', 10, 'x', 20, 'y')$$, 'amounts_edit_not_allowed');
select pg_temp.try('manager voit=non modifie=non : prix du véhicule refusé (amounts_edit_not_allowed)', $$update vehicles set prix_jour = 330 where id = 'f1000000-0000-0000-0000-000000000001'$$, 'amounts_edit_not_allowed');
select pg_temp.try('manager voit=non modifie=non : écriture directe de prix_total refusée', $$update rentals set prix_total = 1 where id = 'a1000000-0000-0000-0000-000000000001'$$, 'permission denied');
select pg_temp.try('manager voit=non modifie=non : écriture directe de la remise refusée', $$update rentals set remise_montant = 99 where id = 'a1000000-0000-0000-0000-000000000001'$$, 'permission denied');
reset role;
select pg_temp.ck('manager voit=non modifie=non : prix en base inchangé', (select frais_supplementaires = 0 and remise_montant = 0 from rentals where id = 'a1000000-0000-0000-0000-000000000001'));
select pg_temp.reset_rental();
update vehicles set prix_jour = 300 where id = 'f1000000-0000-0000-0000-000000000001';

-- ----- manager voit=oui modifie=non
select pg_temp.setp('manager', true, false);
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-0000000000b1');
select pg_temp.try('manager voit=oui modifie=non : remise/frais par fonction serveur refusé (amounts_edit_not_allowed)', $$select set_rental_adjustments('a1000000-0000-0000-0000-000000000001', 10, 'x', 20, 'y')$$, 'amounts_edit_not_allowed');
select pg_temp.try('manager voit=oui modifie=non : prix du véhicule refusé (amounts_edit_not_allowed)', $$update vehicles set prix_jour = 330 where id = 'f1000000-0000-0000-0000-000000000001'$$, 'amounts_edit_not_allowed');
select pg_temp.try('manager voit=oui modifie=non : écriture directe de prix_total refusée', $$update rentals set prix_total = 1 where id = 'a1000000-0000-0000-0000-000000000001'$$, 'permission denied');
select pg_temp.try('manager voit=oui modifie=non : écriture directe de la remise refusée', $$update rentals set remise_montant = 99 where id = 'a1000000-0000-0000-0000-000000000001'$$, 'permission denied');
reset role;
select pg_temp.ck('manager voit=oui modifie=non : prix en base inchangé', (select frais_supplementaires = 0 and remise_montant = 0 from rentals where id = 'a1000000-0000-0000-0000-000000000001'));
select pg_temp.reset_rental();
update vehicles set prix_jour = 300 where id = 'f1000000-0000-0000-0000-000000000001';

-- ----- manager voit=oui modifie=oui
select pg_temp.setp('manager', true, true);
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-0000000000b1');
select pg_temp.try('manager voit=oui modifie=oui : remise/frais par fonction serveur autorisé', $$select set_rental_adjustments('a1000000-0000-0000-0000-000000000001', 10, 'x', 20, 'y')$$);
select pg_temp.try('manager voit=oui modifie=oui : prix du véhicule autorisé', $$update vehicles set prix_jour = 330 where id = 'f1000000-0000-0000-0000-000000000001'$$);
select pg_temp.try('manager voit=oui modifie=oui : écriture directe de prix_total refusée', $$update rentals set prix_total = 1 where id = 'a1000000-0000-0000-0000-000000000001'$$, 'permission denied');
select pg_temp.try('manager voit=oui modifie=oui : écriture directe de la remise refusée', $$update rentals set remise_montant = 99 where id = 'a1000000-0000-0000-0000-000000000001'$$, 'permission denied');
reset role;
select pg_temp.ck('manager voit=oui modifie=oui : prix en base modifié', (select frais_supplementaires = 10 and remise_montant = 20 from rentals where id = 'a1000000-0000-0000-0000-000000000001'));
select pg_temp.reset_rental();
update vehicles set prix_jour = 300 where id = 'f1000000-0000-0000-0000-000000000001';

-- ----- employee voit=non modifie=non
select pg_temp.setp('employee', false, false);
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-0000000000c1');
select pg_temp.try('employee voit=non modifie=non : remise/frais par fonction serveur refusé (amounts_edit_not_allowed)', $$select set_rental_adjustments('a1000000-0000-0000-0000-000000000001', 10, 'x', 20, 'y')$$, 'amounts_edit_not_allowed');
select pg_temp.try('employee voit=non modifie=non : écriture directe de prix_total refusée', $$update rentals set prix_total = 1 where id = 'a1000000-0000-0000-0000-000000000001'$$, 'permission denied');
select pg_temp.try('employee voit=non modifie=non : écriture directe de la remise refusée', $$update rentals set remise_montant = 99 where id = 'a1000000-0000-0000-0000-000000000001'$$, 'permission denied');
reset role;
select pg_temp.ck('employee voit=non modifie=non : prix en base inchangé', (select frais_supplementaires = 0 and remise_montant = 0 from rentals where id = 'a1000000-0000-0000-0000-000000000001'));
select pg_temp.reset_rental();
update vehicles set prix_jour = 300 where id = 'f1000000-0000-0000-0000-000000000001';

-- ----- employee voit=oui modifie=non
select pg_temp.setp('employee', true, false);
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-0000000000c1');
select pg_temp.try('employee voit=oui modifie=non : remise/frais par fonction serveur refusé (amounts_edit_not_allowed)', $$select set_rental_adjustments('a1000000-0000-0000-0000-000000000001', 10, 'x', 20, 'y')$$, 'amounts_edit_not_allowed');
select pg_temp.try('employee voit=oui modifie=non : écriture directe de prix_total refusée', $$update rentals set prix_total = 1 where id = 'a1000000-0000-0000-0000-000000000001'$$, 'permission denied');
select pg_temp.try('employee voit=oui modifie=non : écriture directe de la remise refusée', $$update rentals set remise_montant = 99 where id = 'a1000000-0000-0000-0000-000000000001'$$, 'permission denied');
reset role;
select pg_temp.ck('employee voit=oui modifie=non : prix en base inchangé', (select frais_supplementaires = 0 and remise_montant = 0 from rentals where id = 'a1000000-0000-0000-0000-000000000001'));
select pg_temp.reset_rental();
update vehicles set prix_jour = 300 where id = 'f1000000-0000-0000-0000-000000000001';

-- ----- employee voit=oui modifie=oui
select pg_temp.setp('employee', true, true);
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-0000000000c1');
select pg_temp.try('employee voit=oui modifie=oui : remise/frais par fonction serveur autorisé', $$select set_rental_adjustments('a1000000-0000-0000-0000-000000000001', 10, 'x', 20, 'y')$$);
select pg_temp.try('employee voit=oui modifie=oui : écriture directe de prix_total refusée', $$update rentals set prix_total = 1 where id = 'a1000000-0000-0000-0000-000000000001'$$, 'permission denied');
select pg_temp.try('employee voit=oui modifie=oui : écriture directe de la remise refusée', $$update rentals set remise_montant = 99 where id = 'a1000000-0000-0000-0000-000000000001'$$, 'permission denied');
reset role;
select pg_temp.ck('employee voit=oui modifie=oui : prix en base modifié', (select frais_supplementaires = 10 and remise_montant = 20 from rentals where id = 'a1000000-0000-0000-0000-000000000001'));
select pg_temp.reset_rental();
update vehicles set prix_jour = 300 where id = 'f1000000-0000-0000-0000-000000000001';

-- ===== Caution : la régularisation manuelle suit can_validate_settlement OU can_edit_amounts =====
select pg_temp.setp('employee', false, false);
update agency_departure_policies set employees_can_validate_retenue = false where agency_id = 'aaaaaaaa-0000-0000-0000-000000000001';
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-0000000000c1');
select pg_temp.try('employé sans droit : resolve_deposit_manual refusé', $$select resolve_deposit_manual('d1000000-0000-0000-0000-000000000001', 100, 1900, 'partiellement_retenue')$$, 'amounts_edit_not_allowed');
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a1');
select pg_temp.try('propriétaire : resolve_deposit_manual autorisé', $$select resolve_deposit_manual('d1000000-0000-0000-0000-000000000001', 100, 1900, 'partiellement_retenue')$$);
select pg_temp.as_user('00000000-0000-0000-0000-0000000000d1');
select pg_temp.try('hors agence : set_rental_adjustments → rental_not_found', $$select set_rental_adjustments('a1000000-0000-0000-0000-000000000001', 1, null, 1, null)$$, 'rental_not_found');
reset role;
select pg_temp.ck('historique : régularisation de caution notée', exists (select 1 from agency_audit_log where action = 'deposit_manual_resolution'));

-- ===== Tarifs d'équipement / dommages =====
select pg_temp.setp('manager', true, false);
insert into agency_equipment (agency_id, key, label, category, price) values ('aaaaaaaa-0000-0000-0000-000000000001', 'siege', 'Siège', 'accessoires_loues', 10) on conflict (agency_id, key) do update set price = 10;
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-0000000000b1');
select pg_temp.try('responsable sans droit : prix équipement refusé', $$update agency_equipment set price = 99 where agency_id = 'aaaaaaaa-0000-0000-0000-000000000001' and key = 'siege'$$, 'amounts_edit_not_allowed');
select pg_temp.try('responsable sans droit : réglage non monétaire (libellé) autorisé', $$update agency_equipment set label = 'Siège bébé' where agency_id = 'aaaaaaaa-0000-0000-0000-000000000001' and key = 'siege'$$);
reset role;
select pg_temp.setp('manager', true, true);
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-0000000000b1');
select pg_temp.try('responsable avec droit : prix équipement autorisé', $$update agency_equipment set price = 99 where agency_id = 'aaaaaaaa-0000-0000-0000-000000000001' and key = 'siege'$$);
reset role;
select pg_temp.ck('historique : prix équipement noté (10 → 99)', exists (select 1 from agency_audit_log where action = 'amount_changed' and details -> 'changes' -> 'price' = '[10, 99]'::jsonb));

reset role;
select case when ok then 'OK  ' else 'FAIL' end as r, name, case when ok then '' else detail end as detail from res order by n;
