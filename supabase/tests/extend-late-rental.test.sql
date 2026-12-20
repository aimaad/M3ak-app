-- Tests SQL : prolonger une location EN RETARD (migration 0151).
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

set session_replication_role = replica;
insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000000a1', 'own@x.test'), ('00000000-0000-0000-0000-0000000000c1', 'emp@x.test');
insert into agencies (id, nom, created_by) values ('aaaaaaaa-0000-0000-0000-000000000001', 'Agence A', '00000000-0000-0000-0000-0000000000a1');
insert into agency_members (agency_id, user_id, role, nom_complet) values
  ('aaaaaaaa-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000a1', 'owner', 'Karim Alaoui'),
  ('aaaaaaaa-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000c1', 'employee', 'Sara Bennani');
insert into customers (id, agency_id, nom_complet, telephone) values ('c1000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'Client Un', '0661000001');
insert into vehicles (id, agency_id, immatriculation, marque, modele, prix_jour, statut) values ('f1000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', '1-A-1', 'Dacia', 'Logan', 300, 'disponible');
insert into agency_inspection_settings (agency_id, late_tolerance_minutes, late_fee_per_hour, late_mode) values ('aaaaaaaa-0000-0000-0000-000000000001', 60, 50, 'hourly')
  on conflict (agency_id) do update set late_tolerance_minutes = 60, late_fee_per_hour = 50, late_mode = 'hourly';
-- Louée il y a 5 jours, devait rentrer il y a 3 jours et 30 minutes : en retard de 72 h 30 (73 h entamées).
insert into rentals (id, agency_id, vehicle_id, customer_id, statut, date_debut_prevue, date_fin_prevue, duree_jours, prix_jour_applique, sous_total, accessoires_total, prix_total, caution_montant, acompte_prevu, acompte_paye) values
  ('a1000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'f1000000-0000-0000-0000-000000000001', 'c1000000-0000-0000-0000-000000000001', 'en_cours',
   now() - interval '5 days', now() - interval '3 days 30 minutes', 2, 300, 600, 0, 600, 2000, 0, 0);
set session_replication_role = origin;

set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a1');
select pg_temp.ck('retard : l''aperçu indique ~3 jours de retard et la règle', (select (p -> 'late' ->> 'minutes')::int between 4350 and 4360 and p -> 'late' ->> 'mode' = 'hourly' and (p -> 'late' ->> 'days_started')::int = 4 from (select extension_preview('a1000000-0000-0000-0000-000000000001', now() + interval '2 days') p) s));
select pg_temp.ck('retard : frais de retard selon la règle (3 jours × 300 + 1 h × 50 = 950)', (select (p -> 'late' ->> 'fee')::numeric = 950 from (select extension_preview('a1000000-0000-0000-0000-000000000001', now() + interval '2 days') p) s));
select pg_temp.ck('retard : 2 jours à partir d''aujourd''hui = 600, total = retard 950 + 600 = 1 550', (select (p -> 'late' ->> 'future_days')::int = 2 and (p ->> 'days_price')::numeric = 600 and (p ->> 'extra_total')::numeric = 1550 from (select extension_preview('a1000000-0000-0000-0000-000000000001', now() + interval '2 days') p) s));
select pg_temp.try('retard : une date déjà passée est refusée', $$select extension_preview('a1000000-0000-0000-0000-000000000001', now() - interval '1 day')$$, 'extension_not_after_now');
select pg_temp.try('retard : prolonger vers une date déjà passée est refusé', $$select extend_rental('a1000000-0000-0000-0000-000000000001', now() - interval '1 day', 'distance', 'au_retour')$$, 'extension_not_after_now');
select pg_temp.ck('retard : la location n''a pas bougé après les refus', (select date_fin_prevue < now() - interval '3 days' from rentals_v where id = 'a1000000-0000-0000-0000-000000000001'));
select pg_temp.as_user('00000000-0000-0000-0000-0000000000c1');
select pg_temp.ck('employé sans droit : durée du retard visible, aucun montant', (select (p -> 'late' ->> 'minutes')::int > 4000 and p -> 'late' ->> 'fee' is null and p ->> 'extra_total' is null from (select extension_preview('a1000000-0000-0000-0000-000000000001', now() + interval '2 days') p) s));
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a1');
select pg_temp.try('retard : prolongation de 2 jours (client à distance)', $$select extend_rental('a1000000-0000-0000-0000-000000000001', now() + interval '2 days', 'distance', 'au_retour')$$);
select pg_temp.ck('retard : l''avenant porte retard + prolongation = 1 550 (aucun jour compté deux fois)', (select montant_en_plus = 1550 from avenants_v where numero = 1));
select pg_temp.ck('retard : le prix de la location a augmenté de 1 550 (600 → 2 150)', (select prix_total = 2150 from rentals_v where id = 'a1000000-0000-0000-0000-000000000001'));
select pg_temp.ck('retard : la location n''est plus en retard', (select date_fin_prevue > now() from rentals_v where id = 'a1000000-0000-0000-0000-000000000001'));
reset role;
-- location pas en retard : le calcul d'avant ne change pas (pas de bloc « retard »)
set session_replication_role = replica;
insert into rentals (id, agency_id, vehicle_id, customer_id, statut, date_debut_prevue, date_fin_prevue, duree_jours, prix_jour_applique, sous_total, accessoires_total, prix_total, caution_montant, acompte_prevu, acompte_paye) values
  ('a1000000-0000-0000-0000-000000000002', 'aaaaaaaa-0000-0000-0000-000000000001', 'f1000000-0000-0000-0000-000000000001', 'c1000000-0000-0000-0000-000000000001', 'confirmee',
   now() + interval '20 days', now() + interval '24 days', 4, 300, 1200, 0, 1200, 0, 0, 0);
set session_replication_role = origin;
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a1');
select pg_temp.ck('pas en retard : aucun bloc retard, +2 jours = 600', (select p ->> 'late' is null and (p ->> 'extra_total')::numeric = 600 from (select extension_preview('a1000000-0000-0000-0000-000000000002', (select date_fin_prevue + interval '2 days' from rentals_v where id = 'a1000000-0000-0000-0000-000000000002')) p) s));
reset role;
-- Conflit : la voiture est déjà réservée juste après le retour prévu
set session_replication_role = replica;
insert into vehicles (id, agency_id, immatriculation, marque, modele, prix_jour, statut) values ('f2000000-0000-0000-0000-000000000002', 'aaaaaaaa-0000-0000-0000-000000000001', '2-B-2', 'Dacia', 'Sandero', 300, 'disponible'), ('f3000000-0000-0000-0000-000000000003', 'aaaaaaaa-0000-0000-0000-000000000001', '3-C-3', 'Dacia', 'Duster', 300, 'disponible');
insert into rentals (id, agency_id, vehicle_id, customer_id, statut, date_debut_prevue, date_fin_prevue, duree_jours, prix_jour_applique, sous_total, accessoires_total, prix_total, caution_montant, acompte_prevu, acompte_paye) values
  ('a3000000-0000-0000-0000-000000000003', 'aaaaaaaa-0000-0000-0000-000000000001', 'f2000000-0000-0000-0000-000000000002', 'c1000000-0000-0000-0000-000000000001', 'en_cours', now() - interval '3 days', now() - interval '1 day', 2, 300, 600, 0, 600, 0, 0, 0),
  ('a4000000-0000-0000-0000-000000000004', 'aaaaaaaa-0000-0000-0000-000000000001', 'f2000000-0000-0000-0000-000000000002', 'c1000000-0000-0000-0000-000000000001', 'confirmee', now() + interval '1 day', now() + interval '3 days', 2, 300, 600, 0, 600, 0, 200, 200),
  ('a5000000-0000-0000-0000-000000000005', 'aaaaaaaa-0000-0000-0000-000000000001', 'f3000000-0000-0000-0000-000000000003', 'c1000000-0000-0000-0000-000000000001', 'en_cours', now() - interval '3 days', now() - interval '1 day', 2, 300, 600, 0, 600, 0, 0, 0),
  ('a6000000-0000-0000-0000-000000000006', 'aaaaaaaa-0000-0000-0000-000000000001', 'f3000000-0000-0000-0000-000000000003', 'c1000000-0000-0000-0000-000000000001', 'en_cours', now() - interval '1 day', now() + interval '3 days', 4, 300, 1200, 0, 1200, 0, 0, 0);
set session_replication_role = origin;
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-0000000000c1');
select pg_temp.ck('conflit : l''aperçu liste la réservation gênante (client, acompte)', (select not (p ->> 'free')::boolean and jsonb_array_length(p -> 'conflicts') = 1 and (p -> 'conflicts' -> 0 ->> 'has_payment')::boolean and not (p -> 'conflicts' -> 0 ->> 'started')::boolean from (select extension_preview('a3000000-0000-0000-0000-000000000003', now() + interval '2 days') p) s));
select pg_temp.try('conflit : sans demande explicite, la prolongation est refusée', $$select extend_rental('a3000000-0000-0000-0000-000000000003', now() + interval '2 days', 'distance', 'au_retour')$$, 'extend_conflict');
select pg_temp.ck('conflit : l''autre réservation est intacte', (select statut::text = 'confirmee' from rentals_v where id = 'a4000000-0000-0000-0000-000000000004'));
select pg_temp.try('conflit : prolonger en annulant la réservation (employé)', $$select extend_rental('a3000000-0000-0000-0000-000000000003', now() + interval '2 days', 'distance', 'au_retour', null, true)$$);
select pg_temp.ck('conflit : l''autre réservation est annulée, la prolongation appliquée', (select (select statut::text from rentals_v where id = 'a4000000-0000-0000-0000-000000000004') = 'annulee' and (select date_fin_prevue > now() from rentals_v where id = 'a3000000-0000-0000-0000-000000000003')));
select pg_temp.try('conflit : jamais d''annulation d''une location déjà partie', $$select extend_rental('a5000000-0000-0000-0000-000000000005', now() + interval '2 days', 'distance', 'au_retour', null, true)$$, 'extend_conflict_started');
reset role;
select pg_temp.ck('journal : l''annulation est notée', (select count(*) = 1 from agency_audit_log where action = 'rental_cancelled_for_extension'));
select pg_temp.ck('journal : le retard est noté dans l''événement avenant_created', (select count(*) = 2 from agency_audit_log where action = 'avenant_created' and details ->> 'late_minutes' is not null));

select case when ok then 'OK  ' else 'FAIL' end as r, name, case when ok then '' else detail end as detail from res order by n;
