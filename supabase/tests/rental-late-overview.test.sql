-- Tests SQL : fiche « billet en retard » (migration 0144) — frais de retard, montants masqués, réservations bloquées, client bloqué, relances.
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
set session_replication_role = origin;

-- ===== frais de retard : le calcul unique, selon la règle de l'agence
select pg_temp.ck('à l''heure : 51 h = 2 jours entiers (500) + 3 h (150) = 650', pg_temp.fee('a1000000-0000-0000-0000-000000000001') = 650);
select pg_temp.ck('à l''heure : 22 h 30 → 23 h × 50 = 1150, PLAFONNÉ au prix d''une journée = 250', pg_temp.fee('a1000000-0000-0000-0000-000000000003') = 250);
select pg_temp.ck('30 minutes de retard (tolérance 60 min) : aucun frais', pg_temp.fee('a1000000-0000-0000-0000-000000000002') = 0);
select pg_temp.ck('jours entamés : 51 h = 3 jours', (select days_started = 3 and minutes between 3059 and 3061 and mode = 'hourly' from public.rental_late_fee('a1000000-0000-0000-0000-000000000001')));
update agency_inspection_settings set late_mode = 'daily';
select pg_temp.ck('par jour : 51 h = 3 jours entamés × 250 = 750', pg_temp.fee('a1000000-0000-0000-0000-000000000001') = 750);
select pg_temp.ck('par jour : 22 h 30 = 1 jour entamé = 250', pg_temp.fee('a1000000-0000-0000-0000-000000000003') = 250);
select pg_temp.ck('par jour : dans la tolérance = 0', pg_temp.fee('a1000000-0000-0000-0000-000000000002') = 0);
update agency_inspection_settings set late_mode = 'extend';
select pg_temp.ck('prolongation (jour entier) : 3 × 250 = 750', pg_temp.fee('a1000000-0000-0000-0000-000000000001') = 750);
update agency_inspection_settings set late_extension_prorata = true;
select pg_temp.ck('prolongation au prorata : 250 × 3060 / 1440 = 531,25', pg_temp.fee('a1000000-0000-0000-0000-000000000001') between 531 and 532);
update agency_inspection_settings set late_mode = 'none';
select pg_temp.ck('« ne pas facturer » : aucun frais', pg_temp.fee('a1000000-0000-0000-0000-000000000001') = 0);
update agency_inspection_settings set late_mode = 'hourly', late_extension_prorata = false, late_cap_to_day = false;
select pg_temp.ck('plafond permanent : impossible à désactiver', (select late_cap_to_day from agency_inspection_settings where agency_id = 'aaaaaaaa-0000-0000-0000-000000000001'));
select pg_temp.try('mode inconnu refusé', $$update agency_inspection_settings set late_mode = 'au_hasard'$$, 'late_mode_check');
select pg_temp.try('le calcul interne n''est pas appelable par l''application', $$set role authenticated; select * from public.rental_late_fee('a1000000-0000-0000-0000-000000000001')$$, 'permission denied');
reset role;

-- ===== la fiche : propriétaire (voit les montants)
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a1');
create temp table ov as select public.rental_late_overview('a1000000-0000-0000-0000-000000000001') as j;
grant select on ov to authenticated;
select pg_temp.ck('statut affiché : en retard (celui du serveur)', (select j ->> 'display_status' = 'en_retard' from ov));
select pg_temp.ck('montants : frais 650, location due 750, total dû 1400', (select (j #>> '{amounts,fee}')::numeric = 650 and (j #>> '{amounts,balance}')::numeric = 750 and (j #>> '{amounts,total_due}')::numeric = 1400 from ov));
select pg_temp.ck('la caution couvre 2000 / 1400 → plafonné à 100 %', (select (j #>> '{amounts,coverage}')::int = 100 and (j #>> '{amounts,deposit}')::numeric = 2000 and not (j ->> 'deposit_insufficient')::boolean from ov));
select pg_temp.ck('prix du jour et jours entamés', (select (j #>> '{amounts,daily}')::numeric = 250 and (j ->> 'days_started')::int = 3 and (j ->> 'fee_running')::boolean from ov));
select pg_temp.ck('réservations bloquées : seulement la réservation à venir de la MÊME voiture (ni annulée, ni autre voiture, ni autre agence)',
  (select jsonb_array_length(j -> 'blocked') = 1 and j #>> '{blocked,0,numero}' = 'RES-2026-00010' and j #>> '{blocked,0,customer_name}' = 'Karim Benali' from ov));
select pg_temp.ck('client : nom, CIN masquée au milieu, 4 locations (hors annulée), 1 retard avant celui-ci, adresse', (select j #>> '{customer,cin_masked}' = 'AB•••412' and (j #>> '{customer,rentals}')::int = 5 and (j #>> '{customer,previous_late}')::int = 1 and j #>> '{customer,address}' = 'Rue des Fleurs, Casablanca' from ov));
select pg_temp.ck('propriétaire : peut bloquer', (select (j ->> 'can_block')::boolean from ov));
select pg_temp.ck('pas de relance enregistrée au départ', (select jsonb_array_length(j -> 'events') = 0 from ov));

-- caution qui ne couvre pas tout
select pg_temp.ck('L3 sans caution : total dû 500 + 250 = 750, couvre 0 %', (select (j #>> '{amounts,total_due}')::numeric = 750 and (j #>> '{amounts,coverage}')::int = 0 and (j ->> 'deposit_insufficient')::boolean from (select public.rental_late_overview('a1000000-0000-0000-0000-000000000003') as j) q));

-- ===== relances écrites par le serveur
select public.note_reminder_call('a1000000-0000-0000-0000-000000000001');
select public.note_call_result('a1000000-0000-0000-0000-000000000001', 'no_answer');
select public.note_late_message('a1000000-0000-0000-0000-000000000001');
select pg_temp.ck('journal : appel lancé, résultat, message — avec prénom de l''auteur, plus récent en premier',
  (select jsonb_array_length(j -> 'events') = 3 and j #>> '{events,0,action}' = 'rental_late_message' and j #>> '{events,1,result}' = 'no_answer' and j #>> '{events,1,first_name}' = 'Karim' and j #>> '{events,2,action}' = 'rental_reminder_call'
   from (select public.rental_late_overview('a1000000-0000-0000-0000-000000000001') as j) q));
select pg_temp.try('résultat d''appel inconnu refusé', $$select public.note_call_result('a1000000-0000-0000-0000-000000000001', 'au_hasard')$$, 'result_invalid');

-- ===== blocage du client
select pg_temp.try('bloquer le client (propriétaire)', $$select public.set_customer_blocked('c1000000-0000-0000-0000-000000000001', true, 'a1000000-0000-0000-0000-000000000001')$$);
select pg_temp.ck('client bloqué : la fiche le dit', (select (j #>> '{customer,blocked}')::boolean from (select public.rental_late_overview('a1000000-0000-0000-0000-000000000001') as j) q));
select pg_temp.ck('le blocage est noté dans l''historique avec l''auteur', (select (select count(*) from jsonb_array_elements(j -> 'events') e where e ->> 'action' = 'customer_blocked' and e ->> 'first_name' = 'Karim') = 1 from (select public.rental_late_overview('a1000000-0000-0000-0000-000000000001') as j) q));
reset role;
select pg_temp.try('nouvelle réservation pour un client bloqué : REFUSÉE par le serveur', $$insert into rentals (agency_id, numero, vehicle_id, customer_id, statut, date_debut_prevue, date_fin_prevue) values ('aaaaaaaa-0000-0000-0000-000000000001', 'RES-2026-00090', 'f2000000-0000-0000-0000-000000000002', 'c1000000-0000-0000-0000-000000000001', 'reservee', now() + interval '30 day', now() + interval '32 day')$$, 'customer_blocked');
select pg_temp.try('un autre client peut louer', $$insert into rentals (agency_id, numero, vehicle_id, customer_id, statut, date_debut_prevue, date_fin_prevue) values ('aaaaaaaa-0000-0000-0000-000000000001', 'RES-2026-00091', 'f2000000-0000-0000-0000-000000000002', 'c2000000-0000-0000-0000-000000000002', 'reservee', now() + interval '30 day', now() + interval '32 day')$$);
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a1');
select pg_temp.try('débloquer (manuel)', $$select public.set_customer_blocked('c1000000-0000-0000-0000-000000000001', false, 'a1000000-0000-0000-0000-000000000001')$$);
select pg_temp.ck('débloqué : noté aussi', (select (j #>> '{customer,blocked}')::boolean = false and (select count(*) from jsonb_array_elements(j -> 'events') e where e ->> 'action' = 'customer_unblocked') = 1 from (select public.rental_late_overview('a1000000-0000-0000-0000-000000000001') as j) q));
reset role;
select pg_temp.try('après déblocage : la réservation est acceptée', $$insert into rentals (agency_id, numero, vehicle_id, customer_id, statut, date_debut_prevue, date_fin_prevue) values ('aaaaaaaa-0000-0000-0000-000000000001', 'RES-2026-00092', 'f3000000-0000-0000-0000-000000000003', 'c1000000-0000-0000-0000-000000000001', 'reservee', now() + interval '40 day', now() + interval '42 day')$$);
set role authenticated;

-- ===== responsable
select pg_temp.as_user('00000000-0000-0000-0000-0000000000b1');
select pg_temp.ck('responsable : voit les montants (réglage par défaut) et peut bloquer', (select jsonb_typeof(j -> 'amounts') = 'object' and (j ->> 'can_block')::boolean from (select public.rental_late_overview('a1000000-0000-0000-0000-000000000001') as j) q));
select pg_temp.try('responsable : peut bloquer', $$select public.set_customer_blocked('c2000000-0000-0000-0000-000000000002', true, null)$$);
select public.set_customer_blocked('c2000000-0000-0000-0000-000000000002', false, null);

-- ===== employé SANS droit sur les montants : aucun chiffre, deux indications
select pg_temp.as_user('00000000-0000-0000-0000-0000000000c1');
create temp table ov2 as select public.rental_late_overview('a1000000-0000-0000-0000-000000000001') as j;
grant select on ov2 to authenticated;
select pg_temp.ck('employé sans droit : « amounts » est NULL (aucun montant n''est envoyé)', (select jsonb_typeof(j -> 'amounts') = 'null' from ov2));
select pg_temp.ck('employé sans droit : aucun chiffre d''argent dans toute la réponse (ni frais, ni prix du jour, ni caution)', (select j::text !~ '(fee|daily|per_hour|total_due|deposit|coverage|rental_total|balance)"\s*:\s*[0-9]' from ov2));
select pg_temp.ck('employé sans droit : sait seulement que des frais courent', (select (j ->> 'fee_running')::boolean from ov2));
select pg_temp.ck('employé : ne peut pas bloquer', (select not (j ->> 'can_block')::boolean from ov2));
select pg_temp.try('employé : blocage refusé côté serveur', $$select public.set_customer_blocked('c1000000-0000-0000-0000-000000000001', true, null)$$, 'block_not_allowed');
select pg_temp.try('employé : peut noter un appel', $$select public.note_call_result('a1000000-0000-0000-0000-000000000001', 'joint')$$);

-- ===== autre agence
select pg_temp.as_user('00000000-0000-0000-0000-0000000000d1');
select pg_temp.try('autre agence : fiche refusée', $$select public.rental_late_overview('a1000000-0000-0000-0000-000000000001')$$, 'rental_not_found');
select pg_temp.try('autre agence : blocage refusé', $$select public.set_customer_blocked('c1000000-0000-0000-0000-000000000001', true, null)$$, 'block_not_allowed');
select pg_temp.try('autre agence : résultat d''appel refusé', $$select public.note_call_result('a1000000-0000-0000-0000-000000000001', 'joint')$$, 'rental_not_found');
select pg_temp.try('anonyme : refusé', $$reset role; set role anon; select public.rental_late_overview('a1000000-0000-0000-0000-000000000001')$$, 'permission denied');
reset role;

-- ===== modèle de message : lecture par les membres, écriture par le propriétaire seulement
insert into agency_late_settings (agency_id, message_fr) values ('aaaaaaaa-0000-0000-0000-000000000001', 'Bonjour {{name}}');
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-0000000000c1');
select pg_temp.ck('employé : lit le modèle', (select count(*) = 1 from agency_late_settings));
select pg_temp.try('employé : ne modifie pas le modèle', $$update agency_late_settings set message_fr = 'x' where agency_id = 'aaaaaaaa-0000-0000-0000-000000000001'$$);
select pg_temp.ck('employé : modification sans effet', (select message_fr = 'Bonjour {{name}}' from agency_late_settings));
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a1');
select pg_temp.try('propriétaire : modifie le modèle', $$update agency_late_settings set message_fr = 'Salut' where agency_id = 'aaaaaaaa-0000-0000-0000-000000000001'$$);
select pg_temp.ck('propriétaire : modèle modifié', (select message_fr = 'Salut' from agency_late_settings));
select pg_temp.as_user('00000000-0000-0000-0000-0000000000d1');
select pg_temp.ck('autre agence : ne voit pas le modèle', (select count(*) = 0 from agency_late_settings));
reset role;

select case when ok then 'OK  ' else 'FAIL' end as r, name, case when ok then '' else detail end as detail from res order by n;
