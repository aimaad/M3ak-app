-- Tests SQL : liste des locations en billets (migration 0134) : compteurs, pagination serveur, ordre, masquage des montants.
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
insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000000a1', 'own@x.test'), ('00000000-0000-0000-0000-0000000000c1', 'emp@x.test'), ('00000000-0000-0000-0000-0000000000d1', 'out@x.test');
insert into agencies (id, nom, created_by) values ('aaaaaaaa-0000-0000-0000-000000000001', 'Agence A', '00000000-0000-0000-0000-0000000000a1'), ('bbbbbbbb-0000-0000-0000-000000000002', 'Agence B', '00000000-0000-0000-0000-0000000000d1');
insert into agency_members (agency_id, user_id, role, nom_complet) values
  ('aaaaaaaa-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000a1', 'owner', 'Propriétaire'),
  ('aaaaaaaa-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000c1', 'employee', 'Employé'),
  ('bbbbbbbb-0000-0000-0000-000000000002', '00000000-0000-0000-0000-0000000000d1', 'owner', 'Autre');
insert into customers (id, agency_id, nom_complet, telephone) values ('c1000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'Client Un', '0661000001'),
  ('c2000000-0000-0000-0000-000000000002', 'bbbbbbbb-0000-0000-0000-000000000002', 'Client B', '0661000002');
insert into vehicles (id, agency_id, immatriculation, marque, modele, prix_jour, statut) values ('f1000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', '1-A-1', 'Dacia', 'Logan', 300, 'disponible'),
  ('f2000000-0000-0000-0000-000000000002', 'bbbbbbbb-0000-0000-0000-000000000002', '2-B-2', 'Kia', 'Rio', 300, 'disponible');
insert into vehicles (id, agency_id, immatriculation, marque, modele, prix_jour, statut) values ('f3000000-0000-0000-0000-000000000003', 'aaaaaaaa-0000-0000-0000-000000000001', '3-A-3', 'Kia', 'Picanto', 300, 'disponible'), ('f4000000-0000-0000-0000-000000000004', 'aaaaaaaa-0000-0000-0000-000000000001', '4-A-4', 'Fiat', 'Tipo', 300, 'disponible'), ('f5000000-0000-0000-0000-000000000005', 'aaaaaaaa-0000-0000-0000-000000000001', '5-A-5', 'Opel', 'Corsa', 300, 'disponible');
-- 1 en retard, 1 retour aujourd'hui, 1 sur la route, 1 à venir, 14 terminées (retenue validée / caution rendue), 1 annulée
insert into rentals (id, agency_id, vehicle_id, customer_id, statut, date_debut_prevue, date_fin_prevue, date_depart_reel, duree_jours, prix_jour_applique, sous_total, accessoires_total, prix_total, caution_montant) values
  ('a1000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'f1000000-0000-0000-0000-000000000001', 'c1000000-0000-0000-0000-000000000001', 'en_cours', now() - interval '6 day', now() - interval '2 hour', now() - interval '6 day', 6, 300, 1800, 0, 1800, 2000),
  ('a1000000-0000-0000-0000-000000000002', 'aaaaaaaa-0000-0000-0000-000000000001', 'f3000000-0000-0000-0000-000000000003', 'c1000000-0000-0000-0000-000000000001', 'en_cours', now() - interval '3 day', date_trunc('day', now() at time zone 'Africa/Casablanca') at time zone 'Africa/Casablanca' + interval '23 hour 59 minute', now() - interval '3 day', 3, 300, 900, 0, 900, 2000),
  ('a1000000-0000-0000-0000-000000000003', 'aaaaaaaa-0000-0000-0000-000000000001', 'f4000000-0000-0000-0000-000000000004', 'c1000000-0000-0000-0000-000000000001', 'en_cours', now() - interval '1 day', now() + interval '4 day', now() - interval '1 day', 5, 300, 1500, 0, 1500, 2000),
  ('a1000000-0000-0000-0000-000000000004', 'aaaaaaaa-0000-0000-0000-000000000001', 'f5000000-0000-0000-0000-000000000005', 'c1000000-0000-0000-0000-000000000001', 'confirmee', now() + interval '20 day', now() + interval '22 day', null, 2, 300, 600, 0, 600, 2000),
  ('a1000000-0000-0000-0000-000000000005', 'aaaaaaaa-0000-0000-0000-000000000001', 'f1000000-0000-0000-0000-000000000001', 'c1000000-0000-0000-0000-000000000001', 'annulee', now() + interval '40 day', now() + interval '41 day', null, 1, 300, 300, 0, 300, 2000);
insert into rentals (id, agency_id, vehicle_id, customer_id, statut, date_debut_prevue, date_fin_prevue, date_depart_reel, date_retour_reel, duree_jours, prix_jour_applique, sous_total, accessoires_total, prix_total, caution_montant, acompte_paye)
select gen_random_uuid(), 'aaaaaaaa-0000-0000-0000-000000000001', 'f1000000-0000-0000-0000-000000000001', 'c1000000-0000-0000-0000-000000000001', 'terminee',
  now() - make_interval(days => 40 + i * 3), now() - make_interval(days => 38 + i * 3), now() - make_interval(days => 40 + i * 3), now() - make_interval(days => 38 + i * 3), 2, 300, 600, 0, 600, 0, 600
from generate_series(1, 14) i;
insert into rentals (id, agency_id, vehicle_id, customer_id, statut, date_debut_prevue, date_fin_prevue, duree_jours, prix_jour_applique, sous_total, accessoires_total, prix_total)
values ('b1000000-0000-0000-0000-000000000001', 'bbbbbbbb-0000-0000-0000-000000000002', 'f2000000-0000-0000-0000-000000000002', 'c2000000-0000-0000-0000-000000000002', 'confirmee', now() + interval '5 day', now() + interval '6 day', 1, 300, 300, 0, 300);
insert into contracts (id, agency_id, rental_id, numero, customer_nom, vehicle_immatriculation, vehicle_marque, vehicle_modele, date_debut_prevue, date_fin_prevue)
values ('c0000000-0000-0000-0000-0000000000a1', 'aaaaaaaa-0000-0000-0000-000000000001', 'a1000000-0000-0000-0000-000000000004', 'CTR-2026-00042', 'Client Un', '5-A-5', 'Dacia', 'Sandero', now() + interval '20 day', now() + interval '22 day');
insert into rental_departure_cancellations (rental_id, agency_id, motif, cancelled_by, cancelled_at)
values ('a1000000-0000-0000-0000-000000000005', 'aaaaaaaa-0000-0000-0000-000000000001', 'Erreur de saisie', '00000000-0000-0000-0000-0000000000a1', now() - interval '1 hour');
insert into agency_audit_log (agency_id, actor_id, actor_name, action, target_label, created_at)
values ('aaaaaaaa-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000a1', 'Karim Alaoui', 'rental_departure_cancelled', 'a1000000-0000-0000-0000-000000000005', now() - interval '1 hour');
set session_replication_role = origin;

set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a1');
select pg_temp.ck('compteurs en UNE requête : toutes 18 (sans l''annulée), actives 3, retard 1, route 2, aujourd''hui 1, à venir 1, terminées 14, annulées 1',
  (select toutes = 18 and actives = 3 and retard = 1 and route = 2 and aujourdhui = 1 and venir = 1 and termine = 14 and annulee = 1 and cloturer = 0 from rentals_filter_counts()));
select pg_temp.ck('page 1 de « toutes » : 10 billets, total 18', (select count(*) = 10 and max(total_count) = 18 from list_rentals_page('toutes', 1, 10)));
select pg_temp.ck('page 2 : 8 billets', (select count(*) = 8 from list_rentals_page('toutes', 2, 10)));
select pg_temp.ck('page 3 : vide', (select count(*) = 0 from list_rentals_page('toutes', 3, 10)));
select pg_temp.ck('ordre d''urgence : retard, retour aujourd''hui, sur la route, à venir', (select array_agg(display_status order by ord) = array['en_retard', 'retour_aujourdhui', 'sur_la_route', 'a_venir'] from (select display_status, row_number() over () ord from list_rentals_page('toutes', 1, 4)) x));
select pg_temp.ck('filtre retard : 1 billet avec client et plaque', (select count(*) = 1 and bool_and(customer_name = 'Client Un' and plate = '1-A-1' and vehicle_label = 'Dacia Logan') from list_rentals_page('retard', 1, 10)));
select pg_temp.ck('filtre route : 2 (sur la route + retour aujourd''hui)', (select count(*) = 2 from list_rentals_page('route', 1, 10)));
select pg_temp.ck('filtre inconnu : aucune ligne', (select count(*) = 0 from list_rentals_page('nimporte', 1, 10)));
select pg_temp.ck('par page plafonné à 50', (select count(*) = 18 from list_rentals_page('toutes', 1, 500)));
select pg_temp.ck('propriétaire : la caution est visible', (select bool_or(caution_montant = 2000) and bool_and(amounts_visible) from list_rentals_page('actives', 1, 10)));
select pg_temp.ck('accueil : départs sur une très large période = toutes sauf annulées', (select count(*) = (select count(*) from rentals_v where statut::text <> 'annulee') from list_rentals_page('periode_departs', 1, 50, now() - interval '100 years', now() + interval '100 years')));
select pg_temp.ck('accueil : départs sur une période vide = 0', (select count(*) = 0 from list_rentals_page('periode_departs', 1, 50, now() - interval '200 years', now() - interval '199 years')));
select pg_temp.ck('accueil : retours sur large période = toutes sauf annulées', (select count(*) = (select count(*) from rentals_v where statut::text <> 'annulee') from list_rentals_page('periode_retours', 1, 50, now() - interval '100 years', now() + interval '100 years')));
select pg_temp.ck('accueil : actives « aujourd''hui » = locations en cours', (select count(*) = (select count(*) from rentals_v where statut::text = 'en_cours') from list_rentals_page('periode_actives', 1, 50, date_trunc('day', now()), date_trunc('day', now()) + interval '1 day')));
select pg_temp.ck('accueil : à venir sur large période = non parties', (select count(*) = (select count(*) from rentals_v where statut::text in ('confirmee', 'reservee', 'en_attente_confirmation')) from list_rentals_page('avenir', 1, 50, now() - interval '100 years', now() + interval '100 years')));
select pg_temp.ck('accueil : en attente de confirmation', (select count(*) = (select count(*) from rentals_v where statut::text = 'en_attente_confirmation') from list_rentals_page('attente', 1, 50)));
select pg_temp.ck('« toutes » masque l''annulée ; le filtre annulée la montre', (select count(*) = 0 from list_rentals_page('toutes', 1, 50) where display_status = 'annulee') and (select count(*) = 1 from list_rentals_page('annulee', 1, 10)));
select pg_temp.ck('recherche : une annulée est trouvable par le nom du client', (select count(*) = 19 from list_rentals_page('toutes', 1, 50, null, null, 'client un')));
select pg_temp.ck('recherche par plaque (sans tirets ni espaces)', (select count(*) >= 1 and bool_and(plate = '1-A-1') from list_rentals_page('toutes', 1, 50, null, null, '1a1')));
select pg_temp.ck('recherche par référence', (select bool_or(id = 'a1000000-0000-0000-0000-000000000003') from list_rentals_page('toutes', 1, 50, null, null, (select numero from rentals_v where id = 'a1000000-0000-0000-0000-000000000003'))));
select pg_temp.ck('recherche par numéro de contrat (CTR-…) : la location correspondante, et elle seule', (select count(*) = 1 and bool_and(id = 'a1000000-0000-0000-0000-000000000004') from list_rentals_page('toutes', 1, 50, null, null, 'CTR-2026-00042')));
select pg_temp.ck('recherche par numéro de contrat sans les tirets de casse : « ctr-2026-00042 »', (select count(*) = 1 from list_rentals_page('toutes', 1, 50, null, null, 'ctr-2026-00042')));
select pg_temp.ck('recherche sans résultat', (select count(*) = 0 from list_rentals_page('toutes', 1, 50, null, null, 'zzzzzz')));
select pg_temp.ck('pile « à traiter » : en retard (1) puis à clôturer (0)', (select count(*) = 1 and min(display_status) = 'en_retard' from list_rentals_page('traiter', 1, 10)));
select pg_temp.ck('le billet porte le véhicule et sa photo (ou NULL)', (select bool_and(vehicle_id is not null) from list_rentals_page('retard', 1, 10)));
select pg_temp.ck('en retard : pas de raison de clôture', (select bool_and(closure_reason is null) from list_rentals_page('retard', 1, 10)));
select pg_temp.try('relance : note enregistrée', $$select note_reminder_call('a1000000-0000-0000-0000-000000000001')$$);
select pg_temp.try('relance : pas de doublon sous 5 minutes', $$select note_reminder_call('a1000000-0000-0000-0000-000000000001')$$);
reset role;
select pg_temp.ck('relance : une seule ligne au journal', (select count(*) = 1 from agency_audit_log where action = 'rental_reminder_call'));
set role authenticated;
-- ---- Filtre de dates (0142) : une seule règle de chevauchement pour la page Locations et pour les chiffres de l'accueil
select pg_temp.ck('dates « aujourd''hui » : le retard (parti il y a 6 jours, pas rendu) reste visible ; compteurs sur la période : toutes 3, retard 1, route 2, à venir 0, terminées 0',
  (select toutes = 3 and retard = 1 and route = 2 and venir = 0 and termine = 0 and annulee = 0 from rentals_filter_counts(date_trunc('day', now()), date_trunc('day', now()) + interval '1 day')));
select pg_temp.ck('dates « aujourd''hui » : la pile « retard » contient bien le retard ancien',
  (select count(*) = 1 and bool_and(display_status = 'en_retard') from list_rentals_page('retard', 1, 10, null, null, null, date_trunc('day', now()), date_trunc('day', now()) + interval '1 day')));
select pg_temp.ck('dates « 7 prochains jours » : en cours toujours visibles, la réservation dans 20 jours non',
  (select toutes = 3 and venir = 0 from rentals_filter_counts(date_trunc('day', now()), date_trunc('day', now()) + interval '7 day')));
select pg_temp.ck('dates dans 20 jours : la réservation à venir apparaît (planifiée), pas les terminées',
  (select venir = 1 and termine = 0 from rentals_filter_counts(now() + interval '19 day', now() + interval '25 day')));
select pg_temp.ck('dates passées : les 14 terminées, rien d''autre',
  (select toutes = 14 and termine = 14 and actives = 0 from rentals_filter_counts(now() - interval '100 day', now() - interval '30 day')));
select pg_temp.ck('dates : les annulées sont comptées sur leur période prévue (+40 jours) seulement',
  (select annulee = 1 and toutes = 0 from rentals_filter_counts(now() + interval '39 day', now() + interval '60 day')) and (select annulee = 0 from rentals_filter_counts(date_trunc('day', now()), date_trunc('day', now()) + interval '1 day')));
select pg_temp.ck('dates + pagination serveur : 2 par page, total 3 puis 1 ligne en page 2',
  (select count(*) = 2 and max(total_count) = 3 from list_rentals_page('toutes', 1, 2, null, null, null, date_trunc('day', now()), date_trunc('day', now()) + interval '1 day'))
  and (select count(*) = 1 from list_rentals_page('toutes', 2, 2, null, null, null, date_trunc('day', now()), date_trunc('day', now()) + interval '1 day')));
select pg_temp.ck('dates + recherche : « client un » sur aujourd''hui = 3, pas les 19',
  (select count(*) = 3 from list_rentals_page('toutes', 1, 50, null, null, 'client un', date_trunc('day', now()), date_trunc('day', now()) + interval '1 day')));
select pg_temp.ck('accueil et page Locations : MÊME règle. « actives » sur 7 jours (accueil) = locations parties qui chevauchent la même période (page)',
  (select count(*) > 0 and count(*) = (select count(*) from list_rentals_page('toutes', 1, 50, null, null, null, date_trunc('day', now()) - interval '6 day', date_trunc('day', now()) + interval '1 day') where statut in ('en_cours', 'terminee'))
   from list_rentals_page('periode_actives', 1, 50, date_trunc('day', now()) - interval '6 day', date_trunc('day', now()) + interval '1 day')));
select pg_temp.ck('accueil : chiffre « actives 7 jours » de la maquette = 3 (identique au test TypeScript de periodActivity)',
  (select count(*) = 3 from list_rentals_page('periode_actives', 1, 50, date_trunc('day', now()) - interval '6 day', date_trunc('day', now()) + interval '1 day')));
select pg_temp.ck('accueil : actives « 30 jours » = parties qui chevauchent (3 ; les terminées d''il y a 40 jours et plus sont hors période)',
  (select count(*) = 3 from list_rentals_page('periode_actives', 1, 50, date_trunc('day', now()) - interval '29 day', date_trunc('day', now()) + interval '1 day')));
-- ---- Locations annulées : date, motif et prénom de qui a annulé
select pg_temp.ck('annulée : date, motif et prénom seul (pas le nom de famille)',
  (select count(*) = 1 and bool_and(cancelled_at is not null and cancel_reason = 'Erreur de saisie' and cancelled_by = 'Karim') from list_rentals_page('annulee', 1, 10)));
select pg_temp.ck('annulée : pagination de 10 côté serveur, total 1', (select max(total_count) = 1 from list_rentals_page('annulee', 1, 10)));
select pg_temp.ck('billets non annulés : aucune info d''annulation', (select bool_and(cancelled_at is null and cancel_reason is null) from list_rentals_page('toutes', 1, 50)));
select pg_temp.ck('recherche trouve toujours l''annulée (nom du client), et le filtre de dates la garde sur sa période prévue',
  (select count(*) = 1 from list_rentals_page('toutes', 1, 50, null, null, 'client un', now() + interval '39 day', now() + interval '60 day') where display_status = 'annulee'));
select pg_temp.ck('relance : visible dans l''historique (prénom seulement)', (select count(*) = 1 from rental_history_authors('a1000000-0000-0000-0000-000000000001') where action = 'rental_reminder_call'));
select pg_temp.as_user('00000000-0000-0000-0000-0000000000d1');
select pg_temp.try('relance : refusée sur la location d''une autre agence', $$select note_reminder_call('a1000000-0000-0000-0000-000000000001')$$, 'rental_not_found');
select pg_temp.as_user('00000000-0000-0000-0000-0000000000c1');
select pg_temp.ck('employé sans droit : mêmes billets, montants NULL', (select count(*) = 18 and bool_and(caution_montant is null and not amounts_visible) from list_rentals_page('toutes', 1, 50)));
select pg_temp.ck('employé : mêmes compteurs', (select toutes = 18 and retard = 1 from rentals_filter_counts()));
select pg_temp.as_user('00000000-0000-0000-0000-0000000000d1');
select pg_temp.ck('autre agence : voit seulement ses locations (1), jamais celles de A', (select toutes = 1 from rentals_filter_counts()) and (select count(*) = 1 and bool_and(plate = '2-B-2') from list_rentals_page('toutes', 1, 50)));
select pg_temp.try('anonyme : refusé', $$reset role; set role anon; select * from rentals_filter_counts()$$, 'permission denied');
reset role;

select case when ok then 'OK  ' else 'FAIL' end as r, name, case when ok then '' else detail end as detail from res order by n;
