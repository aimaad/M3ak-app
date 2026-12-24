-- Tests SQL : clôture définitive d'un dossier (caution rendue, dégâts payés, confirmation, droits).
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
insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000000a1', 'own@x.test'), ('00000000-0000-0000-0000-0000000000a2', 'emp@x.test');
insert into agencies (id, nom, created_by) values ('aaaaaaaa-0000-0000-0000-000000000001', 'Agence A', '00000000-0000-0000-0000-0000000000a1');
insert into agency_members (agency_id, user_id, role, nom_complet) values
  ('aaaaaaaa-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000a1', 'owner', 'Propriétaire'),
  ('aaaaaaaa-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000a2', 'employee', 'Employé');
insert into agency_departure_policies (agency_id, inspection_depart_mode, inspection_retour_mode, employees_can_collect, employees_can_validate_retenue) values ('aaaaaaaa-0000-0000-0000-000000000001', 'facultative', 'facultative', true, true);
insert into customers (id, agency_id, nom_complet, telephone) values ('c1000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'Client', '0661000001');
insert into vehicles (id, agency_id, immatriculation, marque, modele, prix_jour)
  select ('f' || n || '000000-0000-0000-0000-00000000000' || n)::uuid, 'aaaaaaaa-0000-0000-0000-000000000001', n || '-A-' || n, 'M', 'X' || n, 300 from generate_series(1, 6) as n;
-- 1 : caution à rendre ; 2 : dégâts > caution (reste à payer) ; 3 : rien à régler ; 4 : retenue non validée ; 5 : caution à rendre, rendue par l'employé
insert into rentals (id, agency_id, vehicle_id, customer_id, statut, date_debut_prevue, date_fin_prevue, date_depart_reel, date_retour_reel, prix_total)
  select ('a' || n || '000000-0000-0000-0000-00000000000' || n)::uuid, 'aaaaaaaa-0000-0000-0000-000000000001', ('f' || n || '000000-0000-0000-0000-00000000000' || n)::uuid, 'c1000000-0000-0000-0000-000000000001', 'terminee', now() - interval '5 days', now() - interval '2 days', now() - interval '5 days', now() - interval '2 days', 0
  from generate_series(1, 5) as n;
insert into deposits (id, agency_id, rental_id, montant_bloque, montant_retenu, montant_restitue, statut)
  select ('d' || n || '000000-0000-0000-0000-00000000000' || n)::uuid, 'aaaaaaaa-0000-0000-0000-000000000001', ('a' || n || '000000-0000-0000-0000-00000000000' || n)::uuid, 2000, 0, 0, 'bloquee' from generate_series(1, 5) as n;
insert into deposit_settlements (agency_id, rental_id, deposit_id, total_retained, total_returned, amount_due, validated_by, validated_at) values
  ('aaaaaaaa-0000-0000-0000-000000000001', 'a1000000-0000-0000-0000-000000000001', 'd1000000-0000-0000-0000-000000000001', 500, 1500, 0, '00000000-0000-0000-0000-0000000000a1', now()),
  ('aaaaaaaa-0000-0000-0000-000000000001', 'a2000000-0000-0000-0000-000000000002', 'd2000000-0000-0000-0000-000000000002', 2000, 0, 300, '00000000-0000-0000-0000-0000000000a1', now()),
  ('aaaaaaaa-0000-0000-0000-000000000001', 'a3000000-0000-0000-0000-000000000003', 'd3000000-0000-0000-0000-000000000003', 2000, 0, 0, '00000000-0000-0000-0000-0000000000a1', now()),
  ('aaaaaaaa-0000-0000-0000-000000000001', 'a4000000-0000-0000-0000-000000000004', 'd4000000-0000-0000-0000-000000000004', 500, 1500, 0, null, null),
  ('aaaaaaaa-0000-0000-0000-000000000001', 'a5000000-0000-0000-0000-000000000005', 'd5000000-0000-0000-0000-000000000005', 500, 1500, 0, '00000000-0000-0000-0000-0000000000a1', now());
set session_replication_role = origin;
set role authenticated;

select pg_temp.as_user('00000000-0000-0000-0000-0000000000a1');
select pg_temp.ck('dossier 1 : à clôturer au départ', (select display_status from rentals_v where id = 'a1000000-0000-0000-0000-000000000001') = 'a_cloturer');
select pg_temp.ck('état : caution 1500 à rendre', (public.rental_closure_state('a1000000-0000-0000-0000-000000000001')->>'refundNeeded')::boolean and (public.rental_closure_state('a1000000-0000-0000-0000-000000000001')->>'toReturn')::numeric = 1500);
select pg_temp.try('clôturer avant de rendre la caution : refusé', $$select public.close_rental_file('a1000000-0000-0000-0000-000000000001')$$, 'refund_pending');
select pg_temp.try('mode de remboursement invalide refusé', $$select public.confirm_deposit_refund('a1000000-0000-0000-0000-000000000001', 'bitcoin')$$, 'invalid_method');
select pg_temp.try('caution rendue en espèces', $$select public.confirm_deposit_refund('a1000000-0000-0000-0000-000000000001', 'especes')$$);
select pg_temp.try('caution déjà rendue : pas deux fois', $$select public.confirm_deposit_refund('a1000000-0000-0000-0000-000000000001', 'especes')$$, 'already_refunded');
select pg_temp.ck('toujours « à clôturer » tant que non confirmé', (select display_status from rentals_v where id = 'a1000000-0000-0000-0000-000000000001') = 'a_cloturer');
select pg_temp.try('confirmation définitive', $$select public.close_rental_file('a1000000-0000-0000-0000-000000000001')$$);
select pg_temp.ck('dossier clôturé : « terminée »', (select display_status from rentals_v where id = 'a1000000-0000-0000-0000-000000000001') = 'terminee');
select pg_temp.try('clôturer deux fois refusé', $$select public.close_rental_file('a1000000-0000-0000-0000-000000000001')$$, 'file_already_closed');
select pg_temp.try('plus de remboursement après clôture', $$select public.confirm_deposit_refund('a1000000-0000-0000-0000-000000000001', 'virement')$$, 'file_already_closed');

select pg_temp.ck('dossier 2 : 300 MAD demandés au client', (public.rental_closure_state('a2000000-0000-0000-0000-000000000002')->>'dueNeeded')::boolean and (public.rental_closure_state('a2000000-0000-0000-0000-000000000002')->>'dueAmount')::numeric = 300);
select pg_temp.try('clôturer sans que le client ait payé : refusé', $$select public.close_rental_file('a2000000-0000-0000-0000-000000000002')$$, 'due_pending');
select pg_temp.try('pas de remboursement quand rien à rendre', $$select public.confirm_deposit_refund('a2000000-0000-0000-0000-000000000002', 'especes')$$, 'nothing_to_refund');
select pg_temp.try('le client a payé 300 (carte)', $$select public.confirm_due_collected('a2000000-0000-0000-0000-000000000002', 'carte')$$);
select pg_temp.ck('un paiement de 300 payé est enregistré', (select coalesce(sum(montant), 0) from payments_v where rental_id = 'a2000000-0000-0000-0000-000000000002' and statut = 'paye') = 300);
select pg_temp.try('confirmation du dossier 2', $$select public.close_rental_file('a2000000-0000-0000-0000-000000000002')$$);
select pg_temp.ck('dossier 2 : « terminée »', (select display_status from rentals_v where id = 'a2000000-0000-0000-0000-000000000002') = 'terminee');

select pg_temp.ck('dossier 3 : rien à rendre ni à payer', not (public.rental_closure_state('a3000000-0000-0000-0000-000000000003')->>'refundNeeded')::boolean and not (public.rental_closure_state('a3000000-0000-0000-0000-000000000003')->>'dueNeeded')::boolean);
select pg_temp.try('confirmation directe du dossier 3', $$select public.close_rental_file('a3000000-0000-0000-0000-000000000003')$$);
select pg_temp.try('dossier 4 : retenue non validée, clôture refusée', $$select public.close_rental_file('a4000000-0000-0000-0000-000000000004')$$, 'settlement_not_validated');

-- employé : autorisé par le réglage de l'agence
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a2');
select pg_temp.try('employé : caution rendue (réglage actif)', $$select public.confirm_deposit_refund('a5000000-0000-0000-0000-000000000005', 'virement')$$);
select pg_temp.try('employé : confirmation (réglage actif)', $$select public.close_rental_file('a5000000-0000-0000-0000-000000000005')$$);
reset role;
update agency_departure_policies set employees_can_validate_retenue = false where agency_id = 'aaaaaaaa-0000-0000-0000-000000000001';
update rental_file_closure set closed_at = null, refunded_at = null where rental_id = 'a5000000-0000-0000-0000-000000000005';
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a2');
select pg_temp.try('employé, réglage coupé : refusé', $$select public.confirm_deposit_refund('a5000000-0000-0000-0000-000000000005', 'especes')$$, 'not_allowed');
select pg_temp.try('employé, réglage coupé : clôture refusée', $$select public.close_rental_file('a5000000-0000-0000-0000-000000000005')$$, 'not_allowed');
reset role;
select case when ok then 'OK  ' else 'FAIL' end as r, name, detail from res order by n;
