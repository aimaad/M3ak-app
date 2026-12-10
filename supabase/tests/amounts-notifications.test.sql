-- Tests SQL : les montants ne sortent pas par les notifications (migration 0129).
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


-- Un paiement est enregistré (hors utilisateur) : les notifications partent à tous les membres.
insert into payments (agency_id, rental_id, montant, methode, statut) values ('aaaaaaaa-0000-0000-0000-000000000001', 'a1000000-0000-0000-0000-000000000001', 300, 'especes', 'paye');
select pg_temp.ck('propriétaire : la notification de paiement contient le montant', (select params ? 'amount' from notifications where recipient_id = '00000000-0000-0000-0000-0000000000a1' and kind = 'payment_received'));
select pg_temp.ck('responsable (voit par défaut) : la notification contient le montant', (select params ? 'amount' from notifications where recipient_id = '00000000-0000-0000-0000-0000000000b1' and kind = 'payment_received'));
select pg_temp.ck('employé (ne voit pas) : la notification existe mais sans aucun montant', (select not (params ? 'amount') and params ? 'customer' from notifications where recipient_id = '00000000-0000-0000-0000-0000000000c1' and kind = 'payment_received'));
-- Le propriétaire autorise les employés à voir : les nouvelles notifications contiennent le montant.
update agency_departure_policies set employees_can_see_amounts = true where agency_id = 'aaaaaaaa-0000-0000-0000-000000000001';
insert into agency_departure_policies select (get_departure_policy('aaaaaaaa-0000-0000-0000-000000000001')).* on conflict do nothing;
update agency_departure_policies set employees_can_see_amounts = true where agency_id = 'aaaaaaaa-0000-0000-0000-000000000001';
insert into payments (agency_id, rental_id, montant, methode, statut) values ('aaaaaaaa-0000-0000-0000-000000000001', 'a1000000-0000-0000-0000-000000000001', 120, 'especes', 'paye');
select pg_temp.ck('employé autorisé à voir : la nouvelle notification contient le montant', (select count(*) = 1 from notifications where recipient_id = '00000000-0000-0000-0000-0000000000c1' and kind = 'payment_received' and params ? 'amount'));
select pg_temp.ck('l''ancienne notification de l''employé reste sans montant', (select count(*) = 1 from notifications where recipient_id = '00000000-0000-0000-0000-0000000000c1' and kind = 'payment_received' and not (params ? 'amount')));

select case when ok then 'OK  ' else 'FAIL' end as r, name, case when ok then '' else detail end as detail from res order by n;
