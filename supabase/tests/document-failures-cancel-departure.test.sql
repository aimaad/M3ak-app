-- Tests SQL : documents à refaire et annulation du départ (migration 0139).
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
insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000000a1', 'own@x.test'), ('00000000-0000-0000-0000-0000000000b1', 'mgr@x.test'), ('00000000-0000-0000-0000-0000000000c1', 'emp@x.test');
insert into agencies (id, nom, created_by) values ('aaaaaaaa-0000-0000-0000-000000000001', 'Agence A', '00000000-0000-0000-0000-0000000000a1');
insert into agency_members (agency_id, user_id, role, nom_complet) values
  ('aaaaaaaa-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000a1', 'owner', 'Karim Alaoui'),
  ('aaaaaaaa-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000b1', 'manager', 'Nadia Tazi'),
  ('aaaaaaaa-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000c1', 'employee', 'Sara Bennani');
insert into customers (id, agency_id, nom_complet, telephone) values ('c1000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'Client Un', '0661000001');
insert into vehicles (id, agency_id, immatriculation, marque, modele, prix_jour, statut) values
  ('f1000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', '1-A-1', 'Dacia', 'Logan', 300, 'en_location'),
  ('f1000000-0000-0000-0000-000000000002', 'aaaaaaaa-0000-0000-0000-000000000001', '2-A-1', 'Dacia', 'Sandero', 300, 'en_location'),
  ('f1000000-0000-0000-0000-000000000003', 'aaaaaaaa-0000-0000-0000-000000000001', '3-A-1', 'Dacia', 'Duster', 300, 'en_location');
insert into rentals (id, agency_id, vehicle_id, customer_id, statut, date_debut_prevue, date_fin_prevue, duree_jours, prix_jour_applique, sous_total, accessoires_total, prix_total, caution_montant, acompte_prevu, acompte_paye, date_depart_reel) values
  ('a1000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'f1000000-0000-0000-0000-000000000001', 'c1000000-0000-0000-0000-000000000001', 'en_cours', timestamptz '2032-01-10 10:00+00', timestamptz '2032-01-14 10:00+00', 4, 300, 1200, 0, 1200, 2000, 0, 0, timestamptz '2032-01-10 10:05+00'),
  ('a1000000-0000-0000-0000-000000000002', 'aaaaaaaa-0000-0000-0000-000000000001', 'f1000000-0000-0000-0000-000000000002', 'c1000000-0000-0000-0000-000000000001', 'en_cours', timestamptz '2032-01-10 10:00+00', timestamptz '2032-01-14 10:00+00', 4, 300, 1200, 0, 1200, 2000, 0, 0, timestamptz '2032-01-10 10:05+00'),
  ('a1000000-0000-0000-0000-000000000003', 'aaaaaaaa-0000-0000-0000-000000000001', 'f1000000-0000-0000-0000-000000000003', 'c1000000-0000-0000-0000-000000000001', 'en_cours', timestamptz '2032-01-10 10:00+00', timestamptz '2032-01-14 10:00+00', 4, 300, 1200, 0, 1200, 2000, 0, 0, timestamptz '2032-01-10 10:05+00'),
  ('a1000000-0000-0000-0000-000000000004', 'aaaaaaaa-0000-0000-0000-000000000001', 'f1000000-0000-0000-0000-000000000001', 'c1000000-0000-0000-0000-000000000001', 'confirmee', timestamptz '2032-02-10 10:00+00', timestamptz '2032-02-14 10:00+00', 4, 300, 1200, 0, 1200, 2000, 0, 0, null);
insert into payments (id, agency_id, rental_id, montant, methode, statut) values ('b1000000-0000-0000-0000-000000000002', 'aaaaaaaa-0000-0000-0000-000000000001', 'a1000000-0000-0000-0000-000000000002', 100, 'especes', 'paye');
insert into inspections (id, agency_id, rental_id, vehicle_id, type, statut) values ('12000000-0000-0000-0000-000000000003', 'aaaaaaaa-0000-0000-0000-000000000001', 'a1000000-0000-0000-0000-000000000003', 'f1000000-0000-0000-0000-000000000003', 'retour', 'en_cours');
set session_replication_role = origin;

set role authenticated;
-- documents à refaire
select pg_temp.as_user('00000000-0000-0000-0000-0000000000c1');
select pg_temp.try('employé : signale un document raté', $$select report_document_failure('a1000000-0000-0000-0000-000000000001', 'contract', 'c2000000-0000-0000-0000-000000000009', 'timeout')$$);
select pg_temp.try('employé : ne peut pas lire la liste des échecs', $$select 1 from document_failures where false$$);
select pg_temp.ck('employé : ne voit aucune carte', (select count(*) = 0 from document_failures));
select pg_temp.as_user('00000000-0000-0000-0000-0000000000b1');
select pg_temp.ck('responsable : voit le document à refaire', (select count(*) = 1 from document_failures where kind = 'contract'));
select pg_temp.try('le signalement répété ne double pas la carte', $$select report_document_failure('a1000000-0000-0000-0000-000000000001', 'contract', 'c2000000-0000-0000-0000-000000000009', 'encore')$$);
select pg_temp.ck('toujours une seule carte', (select count(*) = 1 from document_failures));
select pg_temp.try('écriture directe refusée', $$delete from document_failures$$, 'permission denied');
select pg_temp.try('résolu une fois refait', $$select resolve_document_failure('contract', 'c2000000-0000-0000-0000-000000000009')$$);
select pg_temp.ck('plus de carte', (select count(*) = 0 from document_failures));
-- annuler le départ (erreur)
select pg_temp.as_user('00000000-0000-0000-0000-0000000000b1');
select pg_temp.try('responsable : refusé', $$select cancel_departure_error('a1000000-0000-0000-0000-000000000001', 'erreur de saisie')$$, 'owner_only');
select pg_temp.as_user('00000000-0000-0000-0000-0000000000c1');
select pg_temp.try('employé : refusé', $$select cancel_departure_error('a1000000-0000-0000-0000-000000000001', 'erreur de saisie')$$, 'owner_only');
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a1');
select pg_temp.try('propriétaire : motif obligatoire', $$select cancel_departure_error('a1000000-0000-0000-0000-000000000001', '  ')$$, 'motif_required');
select pg_temp.try('propriétaire : refusé s''il y a un paiement', $$select cancel_departure_error('a1000000-0000-0000-0000-000000000002', 'erreur de saisie')$$, 'departure_cancel_has_payment');
select pg_temp.try('propriétaire : refusé s''il y a un état des lieux de retour', $$select cancel_departure_error('a1000000-0000-0000-0000-000000000003', 'erreur de saisie')$$, 'departure_cancel_has_return_inspection');
select pg_temp.try('propriétaire : refusé si la location n''est pas en cours', $$select cancel_departure_error('a1000000-0000-0000-0000-000000000004', 'erreur de saisie')$$, 'rental_not_in_progress');
select pg_temp.try('propriétaire : annule le départ', $$select cancel_departure_error('a1000000-0000-0000-0000-000000000001', 'Départ enregistré par erreur')$$);
reset role;
select pg_temp.ck('la location est annulée', (select statut::text = 'annulee' from rentals where id = 'a1000000-0000-0000-0000-000000000001'));
select pg_temp.ck('rien n''est supprimé : la date de départ réel est gardée', (select date_depart_reel is not null from rentals where id = 'a1000000-0000-0000-0000-000000000001'));
select pg_temp.ck('la voiture redevient disponible', (select statut::text = 'disponible' from vehicles where id = 'f1000000-0000-0000-0000-000000000001'));
select pg_temp.ck('les autres voitures ne bougent pas', (select statut::text = 'en_location' from vehicles where id = 'f1000000-0000-0000-0000-000000000002'));
select pg_temp.ck('motif et auteur gardés', (select motif = 'Départ enregistré par erreur' and cancelled_by = '00000000-0000-0000-0000-0000000000a1' from rental_departure_cancellations where rental_id = 'a1000000-0000-0000-0000-000000000001'));
select pg_temp.ck('historique : événement noté avec l''auteur', (select count(*) = 1 from agency_audit_log where action = 'rental_departure_cancelled' and actor_name = 'Karim Alaoui'));
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-0000000000c1');
select pg_temp.ck('un employé voit l''annulation dans l''historique', (select count(*) = 1 from rental_departure_cancellations));
select pg_temp.try('une location annulée ne revient pas en arrière', $$update rentals set statut = 'en_cours' where id = 'a1000000-0000-0000-0000-000000000001'$$, '');
select pg_temp.try('la règle générale reste : en cours → annulée refusé par une écriture directe', $$update rentals set statut = 'annulee' where id = 'a1000000-0000-0000-0000-000000000002'$$, 'rental_status_invalid_transition');
reset role;

select case when ok then 'OK  ' else 'FAIL' end as r, name, case when ok then '' else detail end as detail from res order by n;
