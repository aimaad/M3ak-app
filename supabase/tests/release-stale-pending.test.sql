-- Tests SQL : une réservation « en attente » oubliée libère la voiture (migration 0088).
-- À exécuter sur une base locale APRÈS supabase/tests/run-local.sh (stub + migrations).

\set ON_ERROR_STOP off
create temp table res (n serial, name text, ok boolean, detail text);
grant all on res to authenticated;
grant usage, select on sequence res_n_seq to authenticated;
create function pg_temp.ck(label text, cond boolean, detail text default '') returns void
language plpgsql as $$ begin insert into res(name, ok, detail) values (label, coalesce(cond, false), detail); end $$;

set session_replication_role = replica;
insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000000a1', 'owner@x.test');
insert into agencies (id, nom, created_by) values ('aaaaaaaa-0000-0000-0000-000000000001', 'Agence A', '00000000-0000-0000-0000-0000000000a1');
insert into agency_members (agency_id, user_id, role, nom_complet) values ('aaaaaaaa-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000a1', 'owner', 'Owner');
insert into customers (id, agency_id, nom_complet, telephone) values ('c1000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'Client Un', '0661000001');
insert into vehicles (id, agency_id, immatriculation, marque, modele, prix_jour) values
  ('f1000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', '1-A-1', 'Dacia', 'Logan', 300),
  ('f2000000-0000-0000-0000-000000000002', 'aaaaaaaa-0000-0000-0000-000000000001', '2-A-2', 'Renault', 'Clio', 300),
  ('f3000000-0000-0000-0000-000000000003', 'aaaaaaaa-0000-0000-0000-000000000001', '3-A-3', 'Kia', 'Picanto', 300),
  ('f4000000-0000-0000-0000-000000000004', 'aaaaaaaa-0000-0000-0000-000000000001', '4-A-4', 'Peugeot', '208', 300);
-- (id, voiture, statut, ancienneté, acompte payé)
insert into rentals (id, agency_id, vehicle_id, customer_id, statut, date_debut_prevue, date_fin_prevue, created_at, acompte_paye) values
  ('a1000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'f1000000-0000-0000-0000-000000000001', 'c1000000-0000-0000-0000-000000000001', 'en_attente_confirmation', now() + interval '3 days', now() + interval '5 days', now() - interval '10 hours', 0),
  ('a1000000-0000-0000-0000-000000000002', 'aaaaaaaa-0000-0000-0000-000000000001', 'f2000000-0000-0000-0000-000000000002', 'c1000000-0000-0000-0000-000000000001', 'en_attente_confirmation', now() + interval '3 days', now() + interval '5 days', now() - interval '21 hours', 0),
  ('a1000000-0000-0000-0000-000000000003', 'aaaaaaaa-0000-0000-0000-000000000001', 'f3000000-0000-0000-0000-000000000003', 'c1000000-0000-0000-0000-000000000001', 'en_attente_confirmation', now() + interval '3 days', now() + interval '5 days', now() - interval '30 hours', 0),
  ('a1000000-0000-0000-0000-000000000004', 'aaaaaaaa-0000-0000-0000-000000000001', 'f4000000-0000-0000-0000-000000000004', 'c1000000-0000-0000-0000-000000000001', 'en_attente_confirmation', now() + interval '3 days', now() + interval '5 days', now() - interval '30 hours', 100),
  ('a1000000-0000-0000-0000-000000000005', 'aaaaaaaa-0000-0000-0000-000000000001', 'f1000000-0000-0000-0000-000000000001', 'c1000000-0000-0000-0000-000000000001', 'confirmee', now() + interval '10 days', now() + interval '12 days', now() - interval '60 hours', 0);
set session_replication_role = origin;

select public.release_stale_pending_rentals();

select pg_temp.ck('10 h : la réservation reste en attente, sans alerte', (select statut::text from rentals where id = 'a1000000-0000-0000-0000-000000000001') = 'en_attente_confirmation'
  and not exists (select 1 from notifications where kind = 'pending_expiring' and link_id = 'a1000000-0000-0000-0000-000000000001'));
select pg_temp.ck('21 h : toujours en attente, mais une alerte « va être annulée »', (select statut::text from rentals where id = 'a1000000-0000-0000-0000-000000000002') = 'en_attente_confirmation'
  and exists (select 1 from notifications where kind = 'pending_expiring' and link_id = 'a1000000-0000-0000-0000-000000000002'));
select pg_temp.ck('30 h sans acompte : annulée, la voiture est libérée', (select statut::text from rentals where id = 'a1000000-0000-0000-0000-000000000003') = 'annulee');
select pg_temp.ck('30 h avec acompte déjà encaissé : jamais annulée toute seule', (select statut::text from rentals where id = 'a1000000-0000-0000-0000-000000000004') = 'en_attente_confirmation');
select pg_temp.ck('une réservation confirmée n''est jamais touchée', (select statut::text from rentals where id = 'a1000000-0000-0000-0000-000000000005') = 'confirmee');
select pg_temp.ck('l''annulation automatique laisse une trace d''activité', exists (select 1 from agency_audit_log where action = 'rental_cancelled'));

select public.release_stale_pending_rentals();
select pg_temp.ck('rejouer ne crée pas de doublon d''alerte', (select count(*) from notifications where kind = 'pending_expiring' and link_id = 'a1000000-0000-0000-0000-000000000002') = (select count(distinct recipient_id) from notifications where kind = 'pending_expiring' and link_id = 'a1000000-0000-0000-0000-000000000002'));

select case when ok then 'OK  ' else 'FAIL' end as r, name, case when ok then '' else detail end as detail from res order by n;
