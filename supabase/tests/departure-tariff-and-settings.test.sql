-- Tests SQL : barème de départ masqué et écran Équipements ouvert selon les droits (migration 0135).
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

update rentals set statut = 'confirmee' where id = 'a1000000-0000-0000-0000-000000000001';
set role authenticated;
-- barème de départ : propriétaire voit
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a1');
select pg_temp.ck('propriétaire : barème de départ avec montants', (select (get_departure_tariff('a1000000-0000-0000-0000-000000000001') ->> 'visible')::boolean and jsonb_array_length(get_departure_tariff('a1000000-0000-0000-0000-000000000001') -> 'rows') = 30 and (get_departure_tariff('a1000000-0000-0000-0000-000000000001') -> 'rows' -> 0 ->> 'amount') is not null));
-- employé (défaut : ne voit pas ; peut valider la retenue par défaut) → visible via can_validate_settlement
select pg_temp.as_user('00000000-0000-0000-0000-0000000000c1');
select pg_temp.ck('employé qui peut valider la retenue : barème visible', (select (get_departure_tariff('a1000000-0000-0000-0000-000000000001') ->> 'visible')::boolean));
reset role;
update agency_departure_policies set employees_can_validate_retenue = false where agency_id = 'aaaaaaaa-0000-0000-0000-000000000001';
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-0000000000c1');
select pg_temp.ck('employé sans « voir » ni « valider » : montants null, lignes présentes', (select not (j ->> 'visible')::boolean and jsonb_array_length(j -> 'rows') = 30 and (j -> 'rows' -> 0 ->> 'amount') is null and (j -> 'rows' -> 0 ->> 'base') is null and (j ->> 'coefficient') is null and (j ->> 'sha256') is not null from (select get_departure_tariff('a1000000-0000-0000-0000-000000000001') j) q));
reset role;
select pg_temp.setp('employee', true, false);
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-0000000000c1');
select pg_temp.ck('employé avec « voir » : barème visible', (select (get_departure_tariff('a1000000-0000-0000-0000-000000000001') ->> 'visible')::boolean));
select pg_temp.try('damage_amount_for : interne, non appelable', $$select * from damage_amount_for('a1000000-0000-0000-0000-000000000001', 'portiere_avant', 'rayure', 'leger')$$, 'permission denied');

-- écran Équipements : employé avec « voir » seulement → lecture, pas d'écriture
select pg_temp.ck('employé « voir » : lit le barème (montants visibles)', (select count(*) = 30 and bool_and(amount is not null) from damage_tariff_v));
select pg_temp.ck('employé « voir » : lit les équipements', (select count(*) > 0 and bool_or(price is not null) from agency_equipment_v));
select pg_temp.try('employé « voir » seulement : ne peut pas modifier un prix du barème', $$update damage_tariff set amount = 1 where agency_id = 'aaaaaaaa-0000-0000-0000-000000000001'$$);
reset role;
select pg_temp.ck('… et rien n''a changé (0 ligne modifiée par RLS)', (select count(*) = 0 from damage_tariff where amount = 1));
set role authenticated;
select pg_temp.try('employé « voir » seulement : ajout d''équipement refusé', $$select add_agency_equipment('aaaaaaaa-0000-0000-0000-000000000001', 'Siège bébé', 30)$$, 'amounts_edit_not_allowed');
select pg_temp.try('employé « voir » seulement : réinitialisation du barème refusée', $$select reset_damage_prices('aaaaaaaa-0000-0000-0000-000000000001')$$, 'amounts_edit_not_allowed');
reset role;
-- employé avec « modifier »
select pg_temp.setp('employee', true, true);
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-0000000000c1');
select pg_temp.try('employé « modifier » : ajoute un équipement', $$select add_agency_equipment('aaaaaaaa-0000-0000-0000-000000000001', 'Siège bébé', 30)$$);
select pg_temp.try('employé « modifier » : change une case du barème', $$update damage_tariff set amount = 777 where agency_id = 'aaaaaaaa-0000-0000-0000-000000000001' and zone_group = 'portiere' and family = 'rayure' and severity = 'leger'$$);
select pg_temp.ck('… la valeur a changé et se lit par la vue', (select amount = 777 from damage_tariff_v where zone_group = 'portiere' and family = 'rayure' and severity = 'leger'));
select pg_temp.try('employé « modifier » : prix de la clé par véhicule', $$insert into vehicle_equipment_prices (vehicle_id, agency_id, equipment_key, amount) values ('f1000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'cle_telecommande', 900)$$);
select pg_temp.try('employé « modifier » : réinitialise le barème', $$select reset_damage_prices('aaaaaaaa-0000-0000-0000-000000000001')$$);
select pg_temp.try('employé « modifier » : coefficient de catégorie', $$update agency_category_coefficients set coefficient = 1.5 where agency_id = 'aaaaaaaa-0000-0000-0000-000000000001' and car_category = 'suv'$$);
select pg_temp.try('employé « modifier » : ne peut PAS changer les règles de retard (écran Retour réservé au propriétaire)', $$update agency_inspection_settings set late_fee_per_hour = 99 where agency_id = 'aaaaaaaa-0000-0000-0000-000000000001'$$);
reset role;
select pg_temp.ck('… les règles de retard n''ont pas bougé', (select late_fee_per_hour <> 99 from agency_inspection_settings where agency_id = 'aaaaaaaa-0000-0000-0000-000000000001'));
-- retiré : on revient à zéro accès
select pg_temp.setp('employee', false, false);
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-0000000000c1');
select pg_temp.ck('employé sans droits : vues de réglages vides', (select count(*) = 0 from damage_tariff_v) and (select count(*) = 0 from agency_equipment_v));
select pg_temp.try('employé sans droits : modification du barème refusée', $$select reset_damage_prices('aaaaaaaa-0000-0000-0000-000000000001')$$, 'amounts_edit_not_allowed');
reset role;

select case when ok then 'OK  ' else 'FAIL' end as r, name, case when ok then '' else detail end as detail from res order by n;
