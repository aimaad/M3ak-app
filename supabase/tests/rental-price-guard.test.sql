-- Tests SQL : un employé ne peut pas écrire lui-même le prix d'une location (migration 0122, trouvé par l'audit de sécurité).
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
insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000000a1', 'own@x.test'), ('00000000-0000-0000-0000-0000000000c1', 'emp@x.test');
insert into agencies (id, nom, created_by) values ('aaaaaaaa-0000-0000-0000-000000000001', 'Agence A', '00000000-0000-0000-0000-0000000000a1');
insert into agency_members (agency_id, user_id, role, nom_complet) values
  ('aaaaaaaa-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000a1', 'owner', 'Propriétaire'),
  ('aaaaaaaa-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000c1', 'employee', 'Employé');
insert into customers (id, agency_id, nom_complet, telephone) values ('c1000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'Client Un', '0661000001');
insert into vehicles (id, agency_id, immatriculation, marque, modele, prix_jour, statut) values ('f1000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', '1-A-1', 'Dacia', 'Logan', 300, 'disponible');
insert into rentals (id, agency_id, vehicle_id, customer_id, statut, date_debut_prevue, date_fin_prevue, duree_jours, prix_jour_applique, sous_total, accessoires_total, prix_total) values
  ('a1000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'f1000000-0000-0000-0000-000000000001', 'c1000000-0000-0000-0000-000000000001', 'confirmee', timestamptz '2032-01-10 10:00+00', timestamptz '2032-01-14 10:00+00', 4, 300, 1200, 100, 1300);
set session_replication_role = origin;

set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-0000000000c1');
select pg_temp.try('employé : prix_total := 1 refusé', $$reset role; update rentals set prix_total = 1 where id = 'a1000000-0000-0000-0000-000000000001'; set role authenticated$$, 'amounts_edit_not_allowed');
select pg_temp.try('employé : sous_total := 1 refusé', $$reset role; update rentals set sous_total = 1 where id = 'a1000000-0000-0000-0000-000000000001'; set role authenticated$$, 'amounts_edit_not_allowed');
select pg_temp.try('employé : prix_jour_applique := 1 refusé', $$reset role; update rentals set prix_jour_applique = 1 where id = 'a1000000-0000-0000-0000-000000000001'; set role authenticated$$, 'amounts_edit_not_allowed');
select pg_temp.try('employé : duree_jours := 1 refusé', $$reset role; update rentals set duree_jours = 1 where id = 'a1000000-0000-0000-0000-000000000001'; set role authenticated$$, 'amounts_edit_not_allowed');
select pg_temp.try('employé : accessoires_total := 0 refusé (écriture directe)', $$reset role; update rentals set accessoires_total = 0 where id = 'a1000000-0000-0000-0000-000000000001'; set role authenticated$$, 'amounts_edit_not_allowed');
select pg_temp.try('employé : remise toujours refusée (0087)', $$reset role; update rentals set remise_montant = 500 where id = 'a1000000-0000-0000-0000-000000000001'; set role authenticated$$, 'amounts_edit_not_allowed');
select pg_temp.try('employé : modifier les dates reste permis (le serveur recalcule le prix)', $$update rentals set date_fin_prevue = timestamptz '2032-01-13 10:00+00' where id = 'a1000000-0000-0000-0000-000000000001'$$);
reset role; -- lecture hors utilisateur : l'employé ne relit plus les montants (0127)
select pg_temp.ck('le prix a été recalculé par le serveur (3 jours × 300 + 100 d''accessoires = 1000), pas écrit par l''employé', (select prix_total = 1000 and duree_jours = 3 from rentals where id = 'a1000000-0000-0000-0000-000000000001'));
set role authenticated;
select pg_temp.try('employé : crée une location avec prix_total = 1 (accepté mais recalculé)', $$insert into rentals (id, agency_id, vehicle_id, customer_id, statut, date_debut_prevue, date_fin_prevue, prix_total) values ('a2000000-0000-0000-0000-000000000002', 'aaaaaaaa-0000-0000-0000-000000000001', 'f1000000-0000-0000-0000-000000000001', 'c1000000-0000-0000-0000-000000000001', 'confirmee', timestamptz '2033-01-10 10:00+00', timestamptz '2033-01-12 10:00+00', 1)$$);
reset role; -- lecture hors utilisateur : l'employé ne relit plus les montants (0127)
select pg_temp.ck('le prix saisi à la création est ignoré : 2 jours × 300 = 600', (select prix_total = 600 from rentals where id = 'a2000000-0000-0000-0000-000000000002'));
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a1');
select pg_temp.try('propriétaire : peut accorder une remise', $$reset role; update rentals set remise_montant = 100 where id = 'a1000000-0000-0000-0000-000000000001'; set role authenticated$$);
select pg_temp.ck('propriétaire : le prix tient compte de la remise (1000 - 100 = 900)', (select prix_total = 900 from rentals_v where id = 'a1000000-0000-0000-0000-000000000001'));
reset role;

select case when ok then 'OK  ' else 'FAIL' end as r, name, case when ok then '' else detail end as detail from res order by n;
