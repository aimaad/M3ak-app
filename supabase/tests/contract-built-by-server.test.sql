-- Tests SQL : le contrat est fabriqué complet par le serveur, lecture masquée ensuite (migration 0136).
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
select seed_agency_equipment('aaaaaaaa-0000-0000-0000-000000000001');
select seed_damage_tariff('aaaaaaaa-0000-0000-0000-000000000001');
select inspection_pricing_seed('aaaaaaaa-0000-0000-0000-000000000001');
create function pg_temp.setp(role_ text, see boolean, edit boolean) returns void language plpgsql as $$
begin
  if role_ = 'manager' then update agency_departure_policies set managers_can_see_amounts = see, managers_can_edit_amounts = edit where agency_id = 'aaaaaaaa-0000-0000-0000-000000000001';
  else update agency_departure_policies set employees_can_see_amounts = see, employees_can_edit_amounts = edit where agency_id = 'aaaaaaaa-0000-0000-0000-000000000001'; end if;
end $$;
grant execute on function pg_temp.setp(text, boolean, boolean) to authenticated;
update vehicles set prix_semaine = 1800, prix_mois = 6000 where id = 'f1000000-0000-0000-0000-000000000001';

set role authenticated;
-- employé SANS aucun droit sur les montants crée le contrat en envoyant des valeurs fausses (comme le ferait un appareil qui ne voit pas les prix)
select pg_temp.as_user('00000000-0000-0000-0000-0000000000c1');
select pg_temp.try('employé : crée le contrat (valeurs fausses envoyées)', $$insert into contracts (id, agency_id, rental_id, customer_nom, vehicle_immatriculation, vehicle_marque, vehicle_modele, date_debut_prevue, date_fin_prevue, prix_total, caution_montant, snapshot_values)
  values ('c2000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'a1000000-0000-0000-0000-000000000001', 'Client Un', '1-A-1', 'Dacia', 'Logan', timestamptz '2032-01-10 10:00+00', timestamptz '2032-01-14 10:00+00', 0, 0, '{"km_depart":"100","tarif_dommages_depart":"faux"}'::jsonb)$$);
reset role;
select pg_temp.ck('serveur : prix total = celui de la location (1 300), pas 0', (select prix_total = 1300 from contracts where id = 'c2000000-0000-0000-0000-000000000001'));
select pg_temp.ck('serveur : caution = celle de la location (2 000)', (select caution_montant = 2000 from contracts where id = 'c2000000-0000-0000-0000-000000000001'));
select pg_temp.ck('serveur : l''annexe des tarifs de dommage est présente et complète (30 lignes, montants arrondis)', (select (snapshot_values ->> 'tarif_dommages_depart')::jsonb -> 'r' -> 0 ->> 3 is not null and jsonb_array_length((snapshot_values ->> 'tarif_dommages_depart')::jsonb -> 'r') = 30 and (snapshot_values ->> 'tarif_dommages_depart') <> 'faux' from contracts where id = 'c2000000-0000-0000-0000-000000000001'));
select pg_temp.ck('serveur : les autres informations envoyées sont gardées (km)', (select snapshot_values ->> 'km_depart' = '100' from contracts where id = 'c2000000-0000-0000-0000-000000000001'));
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-0000000000c1');
-- mode client : contrat complet tant qu'il n'est pas signé
select pg_temp.ck('mode client : contract_for_signing donne le prix, la caution et l''annexe à l''employé sans droit', (select (j ->> 'prix_total')::numeric = 1300 and (j ->> 'caution_montant')::numeric = 2000 and jsonb_array_length(((j -> 'snapshot_values') ->> 'tarif_dommages_depart')::jsonb -> 'r') = 30 from (select contract_for_signing('c2000000-0000-0000-0000-000000000001') j) q));
-- règle normale pour la lecture
select pg_temp.ck('vue : employé sans droit : prix, caution et annexe masqués', (select prix_total is null and caution_montant is null and not amounts_visible and not (snapshot_values ? 'tarif_dommages_depart') and snapshot_values ->> 'km_depart' = '100' from contracts_v where id = 'c2000000-0000-0000-0000-000000000001'));
select pg_temp.try('table : lecture directe du prix refusée', $$select prix_total from contracts$$, 'permission denied');
select pg_temp.try('table : lecture directe de l''annexe refusée', $$select snapshot_values from contracts$$, 'permission denied');
select pg_temp.try('table : colonnes non financières lisibles', $$select id, numero, statut from contracts$$);
select pg_temp.try('employé : ne peut pas modifier le prix du contrat', $$update contracts set prix_total = 1 where id = 'c2000000-0000-0000-0000-000000000001'$$);
reset role;
select pg_temp.ck('… le prix du contrat n''a pas bougé', (select prix_total = 1300 from contracts where id = 'c2000000-0000-0000-0000-000000000001'));
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a1');
select pg_temp.ck('propriétaire : la vue montre prix, caution et annexe', (select prix_total = 1300 and caution_montant = 2000 and amounts_visible and snapshot_values ? 'tarif_dommages_depart' from contracts_v where id = 'c2000000-0000-0000-0000-000000000001'));
select pg_temp.as_user('00000000-0000-0000-0000-0000000000d1');
select pg_temp.try('autre agence : contract_for_signing refusé', $$select contract_for_signing('c2000000-0000-0000-0000-000000000001')$$, 'forbidden');
select pg_temp.ck('autre agence : la vue ne montre rien', (select count(*) = 0 from contracts_v));
reset role;
-- après la signature : plus de mode client
set session_replication_role = replica;
update contracts set statut = 'signe', signed_at = now(), signed_by = '00000000-0000-0000-0000-0000000000c1', client_signed_at = now(), client_signature_path = 'a/b/c.png', terms_snapshot = null where id = 'c2000000-0000-0000-0000-000000000001';
set session_replication_role = origin;
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-0000000000c1');
select pg_temp.try('contrat signé : contract_for_signing refusé (retour à la règle normale)', $$select contract_for_signing('c2000000-0000-0000-0000-000000000001')$$, 'contract_already_signed');
select pg_temp.ck('contrat signé : employé sans droit ne voit toujours pas les montants', (select prix_total is null and not (snapshot_values ? 'tarif_dommages_depart') from contracts_v where id = 'c2000000-0000-0000-0000-000000000001'));
select pg_temp.ck('l''outil du chat n''expose pas le prix à l''employé sans droit', (select bool_and((c ->> 'total_price') is null) from jsonb_array_elements(chat_tool_contracts() -> 'contracts') c));
reset role;

select case when ok then 'OK  ' else 'FAIL' end as r, name, case when ok then '' else detail end as detail from res order by n;
