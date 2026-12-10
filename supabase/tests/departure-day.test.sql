-- Tests SQL : départ seulement le jour prévu ; « Avancer le départ à aujourd'hui » sans recalcul du prix (migration 0131).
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
insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000000a1', 'own@x.test'), ('00000000-0000-0000-0000-0000000000d1', 'out@x.test');
insert into agencies (id, nom, created_by) values ('aaaaaaaa-0000-0000-0000-000000000001', 'Agence A', '00000000-0000-0000-0000-0000000000a1');
insert into agency_members (agency_id, user_id, role, nom_complet) values ('aaaaaaaa-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000a1', 'owner', 'Propriétaire');
insert into customers (id, agency_id, nom_complet, telephone) values ('c1000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'Client Un', '0661000001');
insert into vehicles (id, agency_id, immatriculation, marque, modele, prix_jour, statut) values ('f1000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', '1-A-1', 'Dacia', 'Logan', 300, 'disponible');
insert into rentals (id, agency_id, vehicle_id, customer_id, statut, date_debut_prevue, date_fin_prevue, duree_jours, prix_jour_applique, sous_total, accessoires_total, prix_total) values
  ('a1000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'f1000000-0000-0000-0000-000000000001', 'c1000000-0000-0000-0000-000000000001', 'confirmee', now() + interval '3 day', now() + interval '7 day', 4, 300, 1200, 0, 1200),
  ('a1000000-0000-0000-0000-000000000002', 'aaaaaaaa-0000-0000-0000-000000000001', 'f1000000-0000-0000-0000-000000000001', 'c1000000-0000-0000-0000-000000000001', 'confirmee', now() + interval '20 day', now() + interval '24 day', 4, 300, 1200, 0, 1200);
insert into contracts (id, agency_id, rental_id, statut, customer_nom, vehicle_immatriculation, vehicle_marque, vehicle_modele, date_debut_prevue, date_fin_prevue)
values ('c0000000-0000-0000-0000-0000000000c1', 'aaaaaaaa-0000-0000-0000-000000000001', 'a1000000-0000-0000-0000-000000000001', 'signe', 'Client Un', '1-A-1', 'Dacia', 'Logan', now() + interval '3 day', now() + interval '7 day');
set session_replication_role = origin;

set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a1');
select pg_temp.try('départ refusé : début prévu dans 3 jours (« Départ prévu le … »)',
  $$select public.start_rental_with_contract('a1000000-0000-0000-0000-000000000001', 'c0000000-0000-0000-0000-0000000000c1', 1000, 100, 'bon', '[]'::jsonb, null)$$, 'departure_wrong_day');
select pg_temp.try('avancer le départ à aujourd''hui : autorisé', $$select public.advance_rental_start_to_today('a1000000-0000-0000-0000-000000000001')$$);
reset role;
select pg_temp.ck('le début prévu est aujourd''hui', (select (date_debut_prevue at time zone 'Africa/Casablanca')::date = (now() at time zone 'Africa/Casablanca')::date from rentals where id = 'a1000000-0000-0000-0000-000000000001'));
select pg_temp.ck('la fin prévue n''a pas bougé', (select date_fin_prevue > now() + interval '6 day' from rentals where id = 'a1000000-0000-0000-0000-000000000001'));
select pg_temp.ck('le prix n''est PAS recalculé (1200, 300/jour) ; la durée suit les dates (7 jours)', (select prix_total = 1200 and sous_total = 1200 and duree_jours = 7 and prix_jour_applique = 300 from rentals where id = 'a1000000-0000-0000-0000-000000000001'));
select pg_temp.ck('« prix à revoir » créé : 4 → 7 jours', (select duree_old = 4 and duree_new = 7 from rental_price_reviews where rental_id = 'a1000000-0000-0000-0000-000000000001'));
select pg_temp.ck('historique : début avancé noté (ancien, nouveau, heure)', exists (select 1 from agency_audit_log where action = 'rental_start_advanced' and details ? 'debut_old' and details ? 'debut_new' and details ? 'changed_at'));
select pg_temp.ck('trace : aucun signal système laissé actif', coalesce(current_setting('m3ak.system', true), '') <> '1');
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a1');
select pg_temp.try('le jour prévu : le contrôle du jour passe (l''erreur suivante est l''inspection de départ)', $$select public.start_rental_with_contract('a1000000-0000-0000-0000-000000000001', 'c0000000-0000-0000-0000-0000000000c1', 1000, 100, 'bon', '[]'::jsonb, null)$$, 'departure_inspection_required');
reset role;
update rentals set statut = 'annulee' where id = 'a1000000-0000-0000-0000-000000000002';
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a1');
select pg_temp.try('avancer une location annulée : refusé', $$select public.advance_rental_start_to_today('a1000000-0000-0000-0000-000000000002')$$, 'rental_departure_already_recorded_or_invalid_state');
select pg_temp.as_user('00000000-0000-0000-0000-0000000000d1');
select pg_temp.try('hors agence : avancer refusé', $$select public.advance_rental_start_to_today('a1000000-0000-0000-0000-000000000001')$$, 'rental_not_found');
reset role;

-- ===== conflit de disponibilité, recalcul / garder, visibilité de « prix à revoir » =====
reset role;
set session_replication_role = replica;
insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000000c1', 'emp@x.test');
insert into agency_members (agency_id, user_id, role, nom_complet) values ('aaaaaaaa-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000c1', 'employee', 'Employé');
insert into vehicles (id, agency_id, immatriculation, marque, modele, prix_jour, statut) values ('f2000000-0000-0000-0000-000000000002', 'aaaaaaaa-0000-0000-0000-000000000001', '2-B-2', 'Renault', 'Clio', 400, 'disponible');
insert into customers (id, agency_id, nom_complet, telephone) values ('c2000000-0000-0000-0000-000000000002', 'aaaaaaaa-0000-0000-0000-000000000001', 'Autre Client', '0661000002');
insert into rentals (id, agency_id, vehicle_id, customer_id, statut, date_debut_prevue, date_fin_prevue, duree_jours, prix_jour_applique, sous_total, accessoires_total, prix_total) values
  ('a2000000-0000-0000-0000-000000000003', 'aaaaaaaa-0000-0000-0000-000000000001', 'f2000000-0000-0000-0000-000000000002', 'c1000000-0000-0000-0000-000000000001', 'confirmee', now() + interval '5 day', now() + interval '9 day', 4, 400, 1600, 0, 1600),
  ('a2000000-0000-0000-0000-000000000004', 'aaaaaaaa-0000-0000-0000-000000000001', 'f2000000-0000-0000-0000-000000000002', 'c2000000-0000-0000-0000-000000000002', 'confirmee', now() + interval '1 day', now() + interval '2 day', 1, 400, 400, 0, 400);
set session_replication_role = origin;
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a1');
select pg_temp.try('avancer : conflit avec la réservation d''un autre client → erreur avec nom et dates', $$select public.advance_rental_start_to_today('a2000000-0000-0000-0000-000000000003')$$, 'advance_conflict: Autre Client|');
reset role;
select pg_temp.ck('conflit : la location n''a pas bougé', (select date_debut_prevue > now() + interval '4 day' from rentals where id = 'a2000000-0000-0000-0000-000000000003'));
-- employé sans droit de modifier : ne peut ni recalculer ni garder ; ne voit pas « prix à revoir »
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-0000000000c1');
select pg_temp.try('employé : recalculer refusé', $$select public.recalculate_rental_price('a1000000-0000-0000-0000-000000000001')$$, 'amounts_edit_not_allowed');
select pg_temp.try('employé : garder le prix refusé', $$select public.keep_rental_price('a1000000-0000-0000-0000-000000000001')$$, 'amounts_edit_not_allowed');
select pg_temp.ck('employé : ne voit aucune ligne « prix à revoir »', (select count(*) = 0 from rental_price_reviews));
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a1');
select pg_temp.ck('propriétaire : voit « prix à revoir »', (select count(*) = 1 from rental_price_reviews));
select pg_temp.try('propriétaire : recalculer OK', $$select public.recalculate_rental_price('a1000000-0000-0000-0000-000000000001')$$);
reset role;
select pg_temp.ck('recalcul : 7 jours × 300 = 2100 (formule serveur), ligne à revoir supprimée',
  (select prix_total = 2100 and sous_total = 2100 and duree_jours = 7 from rentals where id = 'a1000000-0000-0000-0000-000000000001') and not exists (select 1 from rental_price_reviews where rental_id = 'a1000000-0000-0000-0000-000000000001'));
select pg_temp.ck('historique : recalcul noté avec ancien (1200) et nouveau prix (2100)', exists (select 1 from agency_audit_log where action = 'rental_price_changed' and details ->> 'motif' = 'recalcul' and (details ->> 'prix_total_old')::numeric = 1200 and (details ->> 'prix_total_new')::numeric = 2100));

select case when ok then 'OK  ' else 'FAIL' end as r, name, case when ok then '' else detail end as detail from res order by n;
