-- Tests SQL : partie 2 — règles d'inspection de l'agence, saut tracé, verrous serveur, encaissement par les employés, signature, empreinte du contrat (migration 0094).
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
insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000000a1', 'owner@x.test'), ('00000000-0000-0000-0000-0000000000a3', 'emp@x.test'), ('00000000-0000-0000-0000-0000000000c9', 'out@x.test');
insert into agencies (id, nom, created_by) values ('aaaaaaaa-0000-0000-0000-000000000001', 'Agence A', '00000000-0000-0000-0000-0000000000a1');
insert into agency_members (agency_id, user_id, role, nom_complet) values
  ('aaaaaaaa-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000a1', 'owner', 'Owner'),
  ('aaaaaaaa-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000a3', 'employee', 'Employé');
insert into customers (id, agency_id, nom_complet, telephone) values ('c1000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'Client Un', '0661000001');
insert into vehicles (id, agency_id, immatriculation, marque, modele, prix_jour) values ('f1000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', '1-A-1', 'Dacia', 'Logan', 300);
insert into rentals (id, agency_id, vehicle_id, customer_id, statut, date_debut_prevue, date_fin_prevue) values
  ('a1000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'f1000000-0000-0000-0000-000000000001', 'c1000000-0000-0000-0000-000000000001', 'confirmee', now() + interval '1 day', now() + interval '3 days'),
  ('a1000000-0000-0000-0000-000000000002', 'aaaaaaaa-0000-0000-0000-000000000001', 'f1000000-0000-0000-0000-000000000001', 'c1000000-0000-0000-0000-000000000001', 'en_cours', now() - interval '3 days', now() + interval '1 day');
insert into deposits (id, rental_id, agency_id, montant_bloque) values ('d0000000-0000-0000-0000-000000000001', 'a1000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 2000);
insert into contracts (id, agency_id, rental_id, statut, customer_nom, vehicle_immatriculation, vehicle_marque, vehicle_modele, date_debut_prevue, date_fin_prevue)
values ('c0000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'a1000000-0000-0000-0000-000000000001', 'preparation', 'Client Un', '1-A-1', 'Dacia', 'Logan', now(), now() + interval '2 days');
set session_replication_role = origin;

-- ----- valeurs des nouvelles agences : obligatoire, les employés n'encaissent pas
select pg_temp.ck('nouvelle agence : inspection obligatoire au départ et au retour', (select (p).inspection_depart_mode = 'obligatoire' and (p).inspection_retour_mode = 'obligatoire' from (select get_departure_policy('aaaaaaaa-0000-0000-0000-000000000001') as p) q));
select pg_temp.ck('nouvelle agence : les employés ne peuvent pas encaisser', (select not (p).employees_can_collect from (select get_departure_policy('aaaaaaaa-0000-0000-0000-000000000001') as p) q));
select pg_temp.ck('les valeurs par défaut d''une ligne de réglages sont celles des nouvelles agences', (select column_default like '%obligatoire%' from information_schema.columns where table_name = 'agency_departure_policies' and column_name = 'inspection_depart_mode'));

select pg_temp.ck('règle d''encaissement au départ : « acompte » par défaut', (select (p).payment_at_departure = 'acompte' from (select get_departure_policy('aaaaaaaa-0000-0000-0000-000000000001') as p) q));
select pg_temp.try('règle d''encaissement au départ : une valeur inconnue est refusée', $$insert into agency_departure_policies (agency_id, payment_at_departure) values ('aaaaaaaa-0000-0000-0000-000000000001', 'rien')$$, 'payment_at_departure');

set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a3');

-- ----- « Obligatoire » : aucun contournement
select pg_temp.try('obligatoire : passer l''inspection est refusé', $$select public.skip_inspection('a1000000-0000-0000-0000-000000000001', 'depart', 'client_presse')$$, 'inspection_skip_not_allowed');
select pg_temp.try('obligatoire : l''ancienne app ne peut pas non plus ignorer l''inspection', $$insert into inspections (agency_id, rental_id, vehicle_id, type, skipped) values ('aaaaaaaa-0000-0000-0000-000000000001', 'a1000000-0000-0000-0000-000000000001', 'f1000000-0000-0000-0000-000000000001', 'depart', true)$$, 'inspection_skip_not_allowed');
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a1');
select pg_temp.try('obligatoire : même le propriétaire ne peut pas ignorer l''inspection', $$insert into inspections (agency_id, rental_id, vehicle_id, type, skipped) values ('aaaaaaaa-0000-0000-0000-000000000001', 'a1000000-0000-0000-0000-000000000001', 'f1000000-0000-0000-0000-000000000001', 'depart', true)$$, 'inspection_skip_not_allowed');
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a3');
select pg_temp.try('obligatoire : démarrer la location sans inspection est refusé par le serveur', $$update rentals set statut = 'en_cours' where id = 'a1000000-0000-0000-0000-000000000001'$$, 'departure_inspection_required');
select pg_temp.try('obligatoire : clôturer sans inspection de retour est refusé par le serveur', $$update rentals set statut = 'terminee' where id = 'a1000000-0000-0000-0000-000000000002'$$, 'return_inspection_required');

-- ----- inspection v2 incomplète puis complète
insert into inspections (id, agency_id, rental_id, vehicle_id, type, version) values ('12000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'a1000000-0000-0000-0000-000000000001', 'f1000000-0000-0000-0000-000000000001', 'depart', 2);
select pg_temp.try('une seule inspection par location et par type', $$insert into inspections (agency_id, rental_id, vehicle_id, type, version) values ('aaaaaaaa-0000-0000-0000-000000000001', 'a1000000-0000-0000-0000-000000000001', 'f1000000-0000-0000-0000-000000000001', 'depart', 2)$$, 'inspection_already_exists');
select pg_temp.ck('inspection en brouillon : le serveur dit « requise »', (select public.inspection_gate('a1000000-0000-0000-0000-000000000001', 'depart') = 'inspection_required'));
update inspections set etat = 'analysee' where id = '12000000-0000-0000-0000-000000000001';
select pg_temp.ck('analysée mais sans photos : « incomplète »', (select public.inspection_gate('a1000000-0000-0000-0000-000000000001', 'depart') = 'inspection_incomplete'));
-- 8 photos qui visent 8 angles mais que le serveur reconnaît toutes comme « avant » : 1 seule face couverte
insert into inspection_v2_photos (inspection_id, agency_id, angle, kind, seq, url, sha256, validation, detected_face)
select '12000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', a, 'face', 1, 'x/' || a || '.jpg', md5(a) || md5(a || 'x'), 'non_verifiee', null
from unnest(array['avant', 'avant_droit', 'lateral_droit', 'arriere_droit', 'arriere', 'arriere_gauche', 'lateral_gauche', 'avant_gauche']) a;
select pg_temp.ck('8 faces visées, non vérifiées : le serveur compte les faces visées', (select public.inspection_gate('a1000000-0000-0000-0000-000000000001', 'depart') is null));
reset role;
update inspection_v2_photos set detected_face = 'avant', validation = 'valide' where inspection_id = '12000000-0000-0000-0000-000000000001';
select pg_temp.ck('8 photos reconnues toutes comme « avant » : une seule face couverte', (select public.inspection_gate('a1000000-0000-0000-0000-000000000001', 'depart') = 'inspection_incomplete'));
update inspection_v2_photos set detected_face = case angle when 'lateral_droit' then 'droite' when 'lateral_gauche' then 'gauche' else angle end where inspection_id = '12000000-0000-0000-0000-000000000001';
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a3');
select pg_temp.try('inspection complète : le départ est accepté', $$update rentals set statut = 'en_cours' where id = 'a1000000-0000-0000-0000-000000000001'$$);

-- ----- « Facultative » : saut avec raison, tracé
reset role;
insert into agency_departure_policies (agency_id, inspection_depart_mode, inspection_retour_mode, employees_can_collect) values ('aaaaaaaa-0000-0000-0000-000000000001', 'facultative', 'facultative', false);
set session_replication_role = replica; update rentals set statut = 'confirmee' where id = 'a1000000-0000-0000-0000-000000000001'; set session_replication_role = origin;
set session_replication_role = replica;
delete from inspection_v2_photos where inspection_id = '12000000-0000-0000-0000-000000000001';
delete from inspections where id = '12000000-0000-0000-0000-000000000001';
set session_replication_role = origin;
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a3');
select pg_temp.try('facultative : une raison est obligatoire', $$select public.skip_inspection('a1000000-0000-0000-0000-000000000001', 'depart', null)$$, 'skip_reason_required');
select pg_temp.try('facultative : « autre » exige un texte', $$select public.skip_inspection('a1000000-0000-0000-0000-000000000001', 'depart', 'autre', 'x')$$, 'skip_reason_required');
select pg_temp.try('facultative : avec une raison, l''employé peut passer l''inspection', $$select public.skip_inspection('a1000000-0000-0000-0000-000000000001', 'depart', 'client_presse')$$);
select pg_temp.ck('facultative : l''inspection passée est enregistrée avec sa raison, l''auteur et l''heure', (select skipped and skip_reason_code = 'client_presse' and skipped_by = '00000000-0000-0000-0000-0000000000a3' and skipped_at is not null and version = 2 from inspections where rental_id = 'a1000000-0000-0000-0000-000000000001' and type = 'depart'));
select pg_temp.ck('facultative : le saut est inscrit au journal (qui, pourquoi)', (select count(*) = 1 from inspection_audit where action = 'inspection_skipped' and actor_id = '00000000-0000-0000-0000-0000000000a3' and details ->> 'reason' = 'client_presse'));
select pg_temp.ck('facultative : sans kilométrage ni photo du tableau de bord, le départ reste bloqué', (select public.inspection_gate('a1000000-0000-0000-0000-000000000001', 'depart') = 'inspection_dashboard_required'));
update inspections set kilometrage = 48000 where rental_id = 'a1000000-0000-0000-0000-000000000001' and type = 'depart';
insert into inspection_v2_photos (inspection_id, agency_id, angle, kind, seq, url, sha256) select id, agency_id, 'tableau_de_bord', 'interior', 1, 'x/tb.jpg', repeat('e', 64) from inspections where rental_id = 'a1000000-0000-0000-0000-000000000001' and type = 'depart';
select pg_temp.ck('facultative : avec le tableau de bord, le départ est possible', (select public.inspection_gate('a1000000-0000-0000-0000-000000000001', 'depart') is null));
select pg_temp.try('facultative : le départ passe côté serveur', $$update rentals set statut = 'en_cours' where id = 'a1000000-0000-0000-0000-000000000001'$$);
select pg_temp.try('facultative : le retour n''exige rien du serveur (comportement d''avant)', $$update rentals set statut = 'terminee' where id = 'a1000000-0000-0000-0000-000000000002'$$);

-- ----- première inspection d'une voiture (« référence ») faite pendant le départ : elle compte comme l'inspection de départ
reset role;
set session_replication_role = replica;
insert into rentals (id, agency_id, vehicle_id, customer_id, statut, date_debut_prevue, date_fin_prevue) values ('a1000000-0000-0000-0000-000000000003', 'aaaaaaaa-0000-0000-0000-000000000001', 'f1000000-0000-0000-0000-000000000001', 'c1000000-0000-0000-0000-000000000001', 'confirmee', now() + interval '9 days', now() + interval '12 days');
set session_replication_role = origin;
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a3');
select pg_temp.try('référence liée à la location : acceptée', $$insert into inspections (id, agency_id, rental_id, vehicle_id, type, version) values ('12000000-0000-0000-0000-000000000007', 'aaaaaaaa-0000-0000-0000-000000000001', 'a1000000-0000-0000-0000-000000000003', 'f1000000-0000-0000-0000-000000000001', 'reference', 2)$$);
select pg_temp.try('départ ET référence pour la même location : refusé (une seule inspection de départ)', $$insert into inspections (agency_id, rental_id, vehicle_id, type, version) values ('aaaaaaaa-0000-0000-0000-000000000001', 'a1000000-0000-0000-0000-000000000003', 'f1000000-0000-0000-0000-000000000001', 'depart', 2)$$, 'inspection_already_exists');
select pg_temp.ck('la référence en brouillon ne suffit pas', (select public.inspection_gate('a1000000-0000-0000-0000-000000000003', 'depart') = 'inspection_required'));
update inspections set etat = 'analysee' where id = '12000000-0000-0000-0000-000000000007';
insert into inspection_v2_photos (inspection_id, agency_id, angle, kind, seq, url, sha256, validation)
select '12000000-0000-0000-0000-000000000007', 'aaaaaaaa-0000-0000-0000-000000000001', a, 'face', 1, 'x/r' || a || '.jpg', md5('r' || a) || md5(a || 'rr'), 'valide'
from unnest(array['avant', 'avant_droit', 'lateral_droit', 'arriere_droit', 'arriere', 'arriere_gauche', 'lateral_gauche', 'avant_gauche']) a;
select pg_temp.ck('la référence complète compte comme inspection de départ', (select public.inspection_gate('a1000000-0000-0000-0000-000000000003', 'depart') is null));

-- ----- encaissement par les employés
select pg_temp.try('employés non autorisés : un paiement enregistré par un employé est refusé', $$insert into payments (agency_id, rental_id, montant, methode, statut) values ('aaaaaaaa-0000-0000-0000-000000000001', 'a1000000-0000-0000-0000-000000000001', 100, 'especes', 'paye')$$, 'employee_collect_not_allowed');
select pg_temp.try('employés non autorisés : modifier le montant de la caution est refusé', $$reset role; update deposits set montant_restitue = 2000, statut = 'restituee' where id = 'd0000000-0000-0000-0000-000000000001'; set role authenticated$$, 'employee_collect_not_allowed');
select pg_temp.try('employés non autorisés : indiquer « caution reçue » reste possible (sans montant)', $$select public.set_deposit_received('a1000000-0000-0000-0000-000000000001', true)$$);
select pg_temp.ck('« caution reçue » : qui et quand sont enregistrés', (select received_at is not null and received_by = '00000000-0000-0000-0000-0000000000a3' from deposits where id = 'd0000000-0000-0000-0000-000000000001'));
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a1');
select pg_temp.try('le propriétaire peut toujours encaisser', $$insert into payments (agency_id, rental_id, montant, methode, statut) values ('aaaaaaaa-0000-0000-0000-000000000001', 'a1000000-0000-0000-0000-000000000001', 100, 'especes', 'paye')$$);
reset role;
update agency_departure_policies set employees_can_collect = true where agency_id = 'aaaaaaaa-0000-0000-0000-000000000001';
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a3');
select pg_temp.try('employés autorisés : le paiement d''un employé est accepté', $$insert into payments (agency_id, rental_id, montant, methode, statut) values ('aaaaaaaa-0000-0000-0000-000000000001', 'a1000000-0000-0000-0000-000000000001', 50, 'carte', 'paye')$$);

-- ----- signature de l'état des lieux
reset role;
insert into inspections (id, agency_id, rental_id, vehicle_id, type, version) values ('12000000-0000-0000-0000-000000000009', 'aaaaaaaa-0000-0000-0000-000000000001', null, 'f1000000-0000-0000-0000-000000000001', 'reference', 2);
update inspections set etat = 'analysee' where id = '12000000-0000-0000-0000-000000000009';
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a3');
select pg_temp.try('signature : empreinte invalide refusée', $$select public.sign_inspection('12000000-0000-0000-0000-000000000009', 'a/sig.png', 'xyz')$$, 'signature_invalid');
select pg_temp.try('signature : une inspection passée ne se signe pas', $$select public.sign_inspection((select id from inspections where rental_id = 'a1000000-0000-0000-0000-000000000001' and type = 'depart'), 'a/sig.png', repeat('a', 64))$$, 'inspection_not_signable');
select pg_temp.try('signature : le client signe l''état', $$select public.sign_inspection('12000000-0000-0000-0000-000000000009', 'a/sig.png', repeat('a', 64))$$);
select pg_temp.ck('signature : l''inspection est signée, horodatée par le serveur', (select etat = 'signee' and signed_at is not null and signature_sha256 = repeat('a', 64) from inspections where id = '12000000-0000-0000-0000-000000000009'));
select pg_temp.try('signature : une inspection signée ne se modifie plus', $$update inspections set kilometrage = 1 where id = '12000000-0000-0000-0000-000000000009'$$, 'inspection_signed_immutable');
select pg_temp.as_user('00000000-0000-0000-0000-0000000000c9');
select pg_temp.try('signature : refusée à quelqu''un d''une autre entreprise', $$select public.sign_inspection('12000000-0000-0000-0000-000000000009', 'a/sig.png', repeat('a', 64))$$, 'forbidden');

-- ----- empreinte du contrat
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a1');
select pg_temp.try('contrat : l''empreinte se pose une fois', $$update contracts set pdf_sha256 = repeat('b', 64) where id = 'c0000000-0000-0000-0000-000000000001'$$);
select pg_temp.ck('contrat : la date de scellement est posée par le serveur', (select pdf_sealed_at is not null from contracts where id = 'c0000000-0000-0000-0000-000000000001'));
select pg_temp.try('contrat : l''empreinte ne se modifie jamais', $$update contracts set pdf_sha256 = repeat('c', 64) where id = 'c0000000-0000-0000-0000-000000000001'$$, 'contract_seal_immutable');

reset role;
select case when ok then 'OK  ' else 'FAIL' end as r, name, case when ok then '' else detail end as detail from res order by n;
