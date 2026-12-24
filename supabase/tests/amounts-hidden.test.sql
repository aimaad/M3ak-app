-- Tests SQL : les montants sont masqués côté serveur (migration 0127) : vues, droits par colonne, exceptions.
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

set role authenticated;
-- Propriétaire : tout est visible.
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a1');
select pg_temp.ck('propriétaire : rentals_v montre prix_total, caution, acompte', (select prix_total = 1300 and caution_montant = 2000 and acompte_prevu = 500 and amounts_visible from rentals_v));
select pg_temp.ck('propriétaire : payments_v montre le montant', (select montant = 200 from payments_v));
select pg_temp.ck('propriétaire : deposits_v montre la caution', (select montant_bloque = 2000 from deposits_v));
-- Responsable (défaut : voit).
select pg_temp.as_user('00000000-0000-0000-0000-0000000000b1');
select pg_temp.ck('responsable (défaut) : voit les montants', (select prix_total = 1300 from rentals_v));
-- Employé par défaut : rien.
select pg_temp.as_user('00000000-0000-0000-0000-0000000000c1');
select pg_temp.ck('employé : la location est visible mais tous les montants sont NULL',
  (select count(*) = 1 and bool_and(prix_total is null and caution_montant is null and acompte_prevu is null and acompte_paye is null and sous_total is null and prix_jour_applique is null
     and accessoires_total is null and frais_supplementaires is null and remise_montant is null and not amounts_visible) from rentals_v));
select pg_temp.ck('employé : payments_v → montant NULL', (select count(*) = 1 and bool_and(montant is null) from payments_v));
select pg_temp.ck('employé : deposits_v → montants NULL', (select count(*) = 1 and bool_and(montant_bloque is null and montant_retenu is null and montant_restitue is null) from deposits_v));
select pg_temp.ck('employé : « à encaisser maintenant » absent par défaut', (select collect_now is null from rentals_v));
-- Lecture directe des tables : colonnes de montant refusées, autres colonnes permises.
select pg_temp.try('employé : select prix_total dans la table → refusé', $$select prix_total from rentals$$, 'permission denied');
select pg_temp.try('employé : select * dans la table → refusé', $$select * from rentals$$, 'permission denied');
select pg_temp.try('employé : select caution_montant dans la table → refusé', $$select caution_montant from rentals$$, 'permission denied');
select pg_temp.try('employé : select montant dans payments → refusé', $$select montant from payments$$, 'permission denied');
select pg_temp.try('employé : select montant_bloque dans deposits → refusé', $$select montant_bloque from deposits$$, 'permission denied');
select pg_temp.try('employé : select statut, dates dans la table → permis', $$select id, statut, date_debut_prevue from rentals$$);
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a1');
select pg_temp.try('propriétaire aussi : lecture directe du prix refusée (passe par la vue)', $$select prix_total from rentals$$, 'permission denied');
-- Exception : employé autorisé à encaisser → un seul montant, celui que l'agence fait payer au départ.
reset role;
insert into agency_departure_policies select (get_departure_policy('aaaaaaaa-0000-0000-0000-000000000001')).* on conflict do nothing;
update agency_departure_policies set employees_can_collect = true, payment_at_departure = 'acompte' where agency_id = 'aaaaaaaa-0000-0000-0000-000000000001';
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-0000000000c1');
select pg_temp.ck('employé autorisé à encaisser : collect_now = acompte prévu − déjà payé = 300, le reste reste masqué', (select collect_now = 300 and prix_total is null and acompte_prevu is null from rentals_v));
reset role;
update agency_departure_policies set payment_at_departure = 'total' where agency_id = 'aaaaaaaa-0000-0000-0000-000000000001';
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-0000000000c1');
select pg_temp.ck('règle « total » : collect_now = solde 1300 − 200 = 1100', (select collect_now = 1100 from rentals_v));
-- Le propriétaire donne le droit de voir aux employés.
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a1');
select pg_temp.try('propriétaire : employés voient', $$select set_amount_permissions('aaaaaaaa-0000-0000-0000-000000000001', 'employee', true, false)$$);
select pg_temp.as_user('00000000-0000-0000-0000-0000000000c1');
select pg_temp.ck('employé avec le droit : voit tous les montants', (select prix_total = 1300 and caution_montant = 2000 and amounts_visible from rentals_v) and (select montant = 200 from payments_v) and (select montant_bloque = 2000 from deposits_v));
-- Étranger à l'agence : aucune ligne.
select pg_temp.as_user('00000000-0000-0000-0000-0000000000d1');
select pg_temp.ck('étranger : aucune location, aucun paiement, aucune caution dans les vues', (select count(*) from rentals_v) = 0 and (select count(*) from payments_v) = 0 and (select count(*) from deposits_v) = 0);
-- Les écritures non liées aux montants passent toujours (ex. noter une location) et la vue le reflète.
select pg_temp.as_user('00000000-0000-0000-0000-0000000000c1');
select pg_temp.try('employé : modifier les notes reste permis', $$update rentals set notes = 'ok' where id = 'a1000000-0000-0000-0000-000000000001'$$);

-- Statut « à clôturer » : retour fait ET (retenue non validée OU caution non rendue OU reste à encaisser). Les trois réglés → terminée.
reset role;
set session_replication_role = replica;
insert into rentals (id, agency_id, vehicle_id, customer_id, statut, date_debut_prevue, date_fin_prevue, date_depart_reel, date_retour_reel, duree_jours, prix_total, caution_montant) values
  ('a3000000-0000-0000-0000-000000000003', 'aaaaaaaa-0000-0000-0000-000000000001', 'f1000000-0000-0000-0000-000000000001', 'c1000000-0000-0000-0000-000000000001', 'terminee', timestamptz '2031-03-01 10:00+00', timestamptz '2031-03-04 10:00+00', timestamptz '2031-03-01 10:05+00', timestamptz '2031-03-04 09:50+00', 3, 900, 1000);
insert into payments (agency_id, rental_id, montant, methode, statut) values ('aaaaaaaa-0000-0000-0000-000000000001', 'a3000000-0000-0000-0000-000000000003', 900, 'especes', 'paye');
insert into deposits (id, agency_id, rental_id, montant_bloque, statut) values ('d3000000-0000-0000-0000-000000000003', 'aaaaaaaa-0000-0000-0000-000000000001', 'a3000000-0000-0000-0000-000000000003', 1000, 'bloquee');
set session_replication_role = origin;
select pg_temp.ck('terminée, payée, mais caution encore bloquée → à clôturer', (select display_status = 'a_cloturer' from rentals_v where id = 'a3000000-0000-0000-0000-000000000003'));
update deposits set statut = 'restituee', montant_restitue = 1000 where id = 'd3000000-0000-0000-0000-000000000003';
select pg_temp.ck('caution rendue, payée, pas de retenue en attente → terminée', (select display_status = 'terminee' from rentals_v where id = 'a3000000-0000-0000-0000-000000000003'));
delete from payments where rental_id = 'a3000000-0000-0000-0000-000000000003';
insert into payments (agency_id, rental_id, montant, methode, statut) values ('aaaaaaaa-0000-0000-0000-000000000001', 'a3000000-0000-0000-0000-000000000003', 400, 'especes', 'paye');
select pg_temp.ck('caution rendue mais il reste 500 à encaisser → à clôturer', (select display_status = 'a_cloturer' and balance_due = 500 and paid_total = 400 from rentals_v where id = 'a3000000-0000-0000-0000-000000000003'));
update payments set montant = 900 where rental_id = 'a3000000-0000-0000-0000-000000000003';
select pg_temp.ck('tout encaissé → terminée', (select display_status = 'terminee' from rentals_v where id = 'a3000000-0000-0000-0000-000000000003'));
insert into deposit_settlements (agency_id, rental_id, deposit_id, total_retained, total_returned, amount_due) values ('aaaaaaaa-0000-0000-0000-000000000001', 'a3000000-0000-0000-0000-000000000003', 'd3000000-0000-0000-0000-000000000003', 0, 1000, 0);
select pg_temp.ck('retenue pas encore validée → à clôturer', (select display_status = 'a_cloturer' from rentals_v where id = 'a3000000-0000-0000-0000-000000000003'));
update deposit_settlements set validated_at = now() where rental_id = 'a3000000-0000-0000-0000-000000000003';
select pg_temp.ck('retenue validée, tout encaissé, clôture pas encore confirmée → à clôturer', (select display_status = 'a_cloturer' from rentals_v where id = 'a3000000-0000-0000-0000-000000000003'));
insert into rental_file_closure (rental_id, agency_id, refunded_at, closed_at) values ('a3000000-0000-0000-0000-000000000003', 'aaaaaaaa-0000-0000-0000-000000000001', now(), now());
select pg_temp.ck('retenue validée, caution rendue, tout encaissé, clôture confirmée → terminée', (select display_status = 'terminee' from rentals_v where id = 'a3000000-0000-0000-0000-000000000003'));
-- Un employé sans le droit voit le même statut, sans aucun montant.
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-0000000000c1');
select pg_temp.try('anonyme : aucune vue', $$reset role; set role anon; select * from rentals_v$$, 'permission denied');
reset role;

select case when ok then 'OK  ' else 'FAIL' end as r, name, case when ok then '' else detail end as detail from res order by n;
