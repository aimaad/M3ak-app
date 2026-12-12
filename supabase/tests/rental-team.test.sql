-- Tests SQL : « Équipe » d'une location (migration 0148).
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
create function pg_temp.ck(label text, cond boolean, detail text default '') returns void language plpgsql as $$ begin insert into res(name, ok, detail) values (label, coalesce(cond, false), detail); end $$;
create function pg_temp.fee(r uuid) returns numeric language sql as $$ select fee from public.rental_late_fee(r) $$;
grant execute on function pg_temp.as_user(text), pg_temp.try(text, text, text), pg_temp.ck(text, boolean, text) to authenticated;

set session_replication_role = replica;
insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000000a1', 'own@x.test'), ('00000000-0000-0000-0000-0000000000b1', 'mgr@x.test'), ('00000000-0000-0000-0000-0000000000c1', 'emp@x.test'), ('00000000-0000-0000-0000-0000000000d1', 'out@x.test');
insert into agencies (id, nom, created_by) values ('aaaaaaaa-0000-0000-0000-000000000001', 'Agence A', '00000000-0000-0000-0000-0000000000a1'), ('bbbbbbbb-0000-0000-0000-000000000002', 'Agence B', '00000000-0000-0000-0000-0000000000d1');
insert into agency_members (agency_id, user_id, role, nom_complet) values
  ('aaaaaaaa-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000a1', 'owner', 'Karim Alaoui'),
  ('aaaaaaaa-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000b1', 'manager', 'Nadia Gérante'),
  ('aaaaaaaa-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000c1', 'employee', 'Sara Bennani'),
  ('bbbbbbbb-0000-0000-0000-000000000002', '00000000-0000-0000-0000-0000000000d1', 'owner', 'Autre');
insert into agency_inspection_settings (agency_id, late_tolerance_minutes, late_fee_per_hour, late_mode) values ('aaaaaaaa-0000-0000-0000-000000000001', 60, 50, 'hourly');
insert into customers (id, agency_id, nom_complet, telephone, cin_ou_passeport, adresse, ville) values
  ('c1000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'Imad Retard', '0661000001', 'AB123412', 'Rue des Fleurs', 'Casablanca'),
  ('c2000000-0000-0000-0000-000000000002', 'aaaaaaaa-0000-0000-0000-000000000001', 'Karim Benali', '0661000002', null, null, null),
  ('c3000000-0000-0000-0000-000000000003', 'bbbbbbbb-0000-0000-0000-000000000002', 'Client B', '0661000003', null, null, null);
insert into vehicles (id, agency_id, immatriculation, marque, modele, prix_jour) values
  ('f1000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', '1-A-1', 'Peugeot', '208', 250),
  ('f2000000-0000-0000-0000-000000000002', 'aaaaaaaa-0000-0000-0000-000000000001', '2-A-1', 'Dacia', 'Logan', 250),
  ('f3000000-0000-0000-0000-000000000003', 'aaaaaaaa-0000-0000-0000-000000000001', '3-A-1', 'Kia', 'Rio', 250),
  ('f4000000-0000-0000-0000-000000000004', 'bbbbbbbb-0000-0000-0000-000000000002', '4-B-1', 'Kia', 'Rio', 250);
-- L1 : 51 h de retard, 750 à payer, caution 2000 ; L2 : 30 min (dans la tolérance) ; L3 : 22 h 30 (plafond de la journée)
insert into rentals (id, agency_id, vehicle_id, customer_id, statut, numero, date_debut_prevue, date_fin_prevue, date_depart_reel, duree_jours, prix_jour_applique, sous_total, prix_total, caution_montant) values
  ('a1000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'f1000000-0000-0000-0000-000000000001', 'c1000000-0000-0000-0000-000000000001', 'en_cours', 'RES-2026-00001', now() - interval '5 day', now() - interval '51 hours', now() - interval '5 day', 3, 250, 750, 750, 2000),
  ('a1000000-0000-0000-0000-000000000002', 'aaaaaaaa-0000-0000-0000-000000000001', 'f2000000-0000-0000-0000-000000000002', 'c1000000-0000-0000-0000-000000000001', 'en_cours', 'RES-2026-00002', now() - interval '3 day', now() - interval '30 minutes', now() - interval '3 day', 3, 250, 750, 750, 2000),
  ('a1000000-0000-0000-0000-000000000003', 'aaaaaaaa-0000-0000-0000-000000000001', 'f3000000-0000-0000-0000-000000000003', 'c1000000-0000-0000-0000-000000000001', 'en_cours', 'RES-2026-00003', now() - interval '3 day', now() - interval '22 hours 30 minutes', now() - interval '3 day', 2, 250, 500, 500, 0),
  -- réservations à venir sur la voiture de L1 : une confirmée (bloquée), une annulée (non), une autre voiture (non), une autre agence (non)
  ('a1000000-0000-0000-0000-0000000000f1', 'aaaaaaaa-0000-0000-0000-000000000001', 'f1000000-0000-0000-0000-000000000001', 'c2000000-0000-0000-0000-000000000002', 'confirmee', 'RES-2026-00010', now() + interval '3 day', now() + interval '10 day', null, 7, 250, 1750, 1750, 0),
  ('a1000000-0000-0000-0000-0000000000f2', 'aaaaaaaa-0000-0000-0000-000000000001', 'f1000000-0000-0000-0000-000000000001', 'c2000000-0000-0000-0000-000000000002', 'annulee', 'RES-2026-00011', now() + interval '12 day', now() + interval '14 day', null, 2, 250, 500, 500, 0),
  ('a1000000-0000-0000-0000-0000000000f3', 'aaaaaaaa-0000-0000-0000-000000000001', 'f2000000-0000-0000-0000-000000000002', 'c2000000-0000-0000-0000-000000000002', 'confirmee', 'RES-2026-00012', now() + interval '3 day', now() + interval '5 day', null, 2, 250, 500, 500, 0),
  ('b1000000-0000-0000-0000-000000000001', 'bbbbbbbb-0000-0000-0000-000000000002', 'f4000000-0000-0000-0000-000000000004', 'c3000000-0000-0000-0000-000000000003', 'en_cours', 'RES-B-00001', now() - interval '5 day', now() - interval '2 day', now() - interval '5 day', 3, 250, 750, 750, 0),
  -- retard ANTÉRIEUR du même client : rendue 3 jours après la date prévue ; et une location rendue à l'heure
  ('a1000000-0000-0000-0000-0000000000e1', 'aaaaaaaa-0000-0000-0000-000000000001', 'f3000000-0000-0000-0000-000000000003', 'c1000000-0000-0000-0000-000000000001', 'terminee', 'RES-2026-00020', now() - interval '60 day', now() - interval '57 day', now() - interval '60 day', 3, 250, 750, 750, 0),
  ('a1000000-0000-0000-0000-0000000000e2', 'aaaaaaaa-0000-0000-0000-000000000001', 'f3000000-0000-0000-0000-000000000003', 'c1000000-0000-0000-0000-000000000001', 'terminee', 'RES-2026-00021', now() - interval '50 day', now() - interval '48 day', now() - interval '50 day', 2, 250, 500, 500, 0);
update rentals set date_retour_reel = date_fin_prevue + interval '3 day' where id = 'a1000000-0000-0000-0000-0000000000e1';
update rentals set date_retour_reel = date_fin_prevue where id = 'a1000000-0000-0000-0000-0000000000e2';
insert into deposits (rental_id, agency_id, montant_bloque) values ('a1000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 2000);
insert into agency_audit_log (agency_id, actor_id, actor_name, action, target_label) values
  ('aaaaaaaa-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000c1', 'Youssef Réserve', 'rental_created', 'RES-2026-00001'),
  ('aaaaaaaa-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000a1', 'Imad Remise', 'rental_started', 'RES-2026-00001'),
  ('aaaaaaaa-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000a1', 'Imad Remise', 'rental_call_result', 'RES-2026-00001');
set session_replication_role = origin;
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a1');
select pg_temp.ck('le propriétaire voit qui a réservé et qui a remis (pas les appels)', (select count(*) = 2 and bool_or(first_name = 'Youssef') and bool_or(first_name = 'Imad') from public.rental_team('a1000000-0000-0000-0000-000000000001')));
select pg_temp.as_user('00000000-0000-0000-0000-0000000000b1');
select pg_temp.ck('le responsable aussi', (select count(*) = 2 from public.rental_team('a1000000-0000-0000-0000-000000000001')));
select pg_temp.as_user('00000000-0000-0000-0000-0000000000c1');
select pg_temp.ck('l''employé ne reçoit rien', (select count(*) = 0 from public.rental_team('a1000000-0000-0000-0000-000000000001')));
select pg_temp.as_user('00000000-0000-0000-0000-0000000000d1');
select pg_temp.ck('une autre agence ne reçoit rien', (select count(*) = 0 from public.rental_team('a1000000-0000-0000-0000-000000000001')));
reset role;

select case when ok then 'OK  ' else 'FAIL' end as r, name, case when ok then '' else detail end as detail from res order by n;
