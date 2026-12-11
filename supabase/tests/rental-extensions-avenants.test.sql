-- Tests SQL : prolongation et avenants (migration 0138).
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
insert into agencies (id, nom, created_by) values ('aaaaaaaa-0000-0000-0000-000000000001', 'Agence A', '00000000-0000-0000-0000-0000000000a1'), ('aaaaaaaa-0000-0000-0000-000000000002', 'Agence B', '00000000-0000-0000-0000-0000000000d1');
insert into agency_members (agency_id, user_id, role, nom_complet) values
  ('aaaaaaaa-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000a1', 'owner', 'Karim Alaoui'),
  ('aaaaaaaa-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000c1', 'employee', 'Sara Bennani'),
  ('aaaaaaaa-0000-0000-0000-000000000002', '00000000-0000-0000-0000-0000000000d1', 'owner', 'Autre Agence');
insert into customers (id, agency_id, nom_complet, telephone) values ('c1000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'Client Un', '0661000001'), ('c1000000-0000-0000-0000-000000000002', 'aaaaaaaa-0000-0000-0000-000000000001', 'Client Deux', '0661000002');
insert into vehicles (id, agency_id, immatriculation, marque, modele, prix_jour, statut) values ('f1000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', '1-A-1', 'Dacia', 'Logan', 300, 'disponible');
insert into rentals (id, agency_id, vehicle_id, customer_id, statut, date_debut_prevue, date_fin_prevue, duree_jours, prix_jour_applique, sous_total, accessoires_total, prix_total, caution_montant, acompte_prevu, acompte_paye) values
  ('a1000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'f1000000-0000-0000-0000-000000000001', 'c1000000-0000-0000-0000-000000000001', 'confirmee', timestamptz '2032-01-10 10:00+00', timestamptz '2032-01-14 10:00+00', 4, 300, 1200, 0, 1200, 2000, 0, 0);
set session_replication_role = origin;

set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-0000000000c1');
select pg_temp.ck('employé sans droit : aperçu +2 jours libre', (select (p ->> 'free')::boolean and (p ->> 'extra_days')::int = 2 from (select extension_preview('a1000000-0000-0000-0000-000000000001', timestamptz '2032-01-16 10:00+00') p) s));
select pg_temp.ck('employé sans droit : aucun montant dans l''aperçu', (select p ->> 'extra_total' is null and p ->> 'per_day' is null and (p ->> 'amounts_visible')::boolean = false from (select extension_preview('a1000000-0000-0000-0000-000000000001', timestamptz '2032-01-16 10:00+00') p) s));
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a1');
select pg_temp.ck('propriétaire : +2 jours = 600 MAD, 300 par jour', (select (p ->> 'extra_total')::numeric = 600 and (p ->> 'per_day')::numeric = 300 from (select extension_preview('a1000000-0000-0000-0000-000000000001', timestamptz '2032-01-16 10:00+00') p) s));
select pg_temp.as_user('00000000-0000-0000-0000-0000000000d1');
select pg_temp.try('autre agence : aperçu refusé', $$select extension_preview('a1000000-0000-0000-0000-000000000001', timestamptz '2032-01-16 10:00+00')$$, 'rental_not_found');
select pg_temp.try('autre agence : prolongation refusée', $$select extend_rental('a1000000-0000-0000-0000-000000000001', timestamptz '2032-01-16 10:00+00', 'distance', 'au_retour')$$, 'rental_not_found');
select pg_temp.as_user('00000000-0000-0000-0000-0000000000c1');
select pg_temp.try('mode présent sans signature refusé', $$select extend_rental('a1000000-0000-0000-0000-000000000001', timestamptz '2032-01-16 10:00+00', 'present', 'au_retour')$$, 'extension_signature_required');
select pg_temp.try('date de retour avant l''actuelle refusée', $$select extend_rental('a1000000-0000-0000-0000-000000000001', timestamptz '2032-01-13 10:00+00', 'distance', 'au_retour')$$, 'extension_not_after_end');
select pg_temp.try('signature d''une autre agence refusée', $$select extend_rental('a1000000-0000-0000-0000-000000000001', timestamptz '2032-01-16 10:00+00', 'present', 'au_retour', 'bbbbbbbb/x.png')$$, 'storage_path_invalid');
reset role;
-- une autre location réserve la voiture à partir du 17 janvier
set session_replication_role = replica;
insert into rentals (id, agency_id, vehicle_id, customer_id, statut, date_debut_prevue, date_fin_prevue, duree_jours, prix_jour_applique, sous_total, accessoires_total, prix_total, caution_montant, acompte_prevu, acompte_paye) values
  ('a1000000-0000-0000-0000-000000000002', 'aaaaaaaa-0000-0000-0000-000000000001', 'f1000000-0000-0000-0000-000000000001', 'c1000000-0000-0000-0000-000000000002', 'confirmee', timestamptz '2032-01-17 10:00+00', timestamptz '2032-01-19 10:00+00', 2, 300, 600, 0, 600, 2000, 0, 0);
set session_replication_role = origin;
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-0000000000c1');
select pg_temp.ck('conflit : l''aperçu le signale avec client et date', (select not (p ->> 'free')::boolean and p ->> 'conflict_client' = 'Client Deux' and p ->> 'conflict_from' is not null from (select extension_preview('a1000000-0000-0000-0000-000000000001', timestamptz '2032-01-20 10:00+00') p) s));
select pg_temp.try('conflit : la prolongation est refusée', $$select extend_rental('a1000000-0000-0000-0000-000000000001', timestamptz '2032-01-20 10:00+00', 'distance', 'au_retour')$$, 'extend_conflict');
select pg_temp.ck('conflit : la date de retour n''a pas bougé', (select date_fin_prevue = timestamptz '2032-01-14 10:00+00' from rentals_v where id = 'a1000000-0000-0000-0000-000000000001'));
-- prolongation à distance par l'employé sans droit
select pg_temp.try('employé : prolonge à distance (+2 jours)', $$select extend_rental('a1000000-0000-0000-0000-000000000001', timestamptz '2032-01-16 10:00+00', 'distance', 'au_retour')$$);
select pg_temp.ck('la nouvelle date s''applique tout de suite', (select date_fin_prevue = timestamptz '2032-01-16 10:00+00' and duree_jours = 6 from rentals_v where id = 'a1000000-0000-0000-0000-000000000001'));
select pg_temp.ck('avenant n°1 : accord à distance, +2 jours, auteur Sara, montant caché', (select numero = 1 and statut = 'accord_distance' and jours_en_plus = 2 and created_by_first_name = 'Sara' and montant_en_plus is null and not amounts_visible from avenants_v where rental_id = 'a1000000-0000-0000-0000-000000000001'));
select pg_temp.ck('mode client : l''aperçu montre le prix (600) quand l''écran est tendu au client', (select (p ->> 'extra_total')::numeric = 600 from (select extension_preview('a1000000-0000-0000-0000-000000000001', timestamptz '2032-01-18 10:00+00', true) p) s));
select pg_temp.ck('mode client : aperçu +4 jours = 1 200 pour l''employé', (select (p ->> 'extra_total')::numeric = 1200 from (select extension_preview('a1000000-0000-0000-0000-000000000001', timestamptz '2032-01-20 10:00+00', true) p) s));
select pg_temp.ck('le créateur relit son avenant complet (600) avant le PDF', (select (avenant_for_document((select id from avenants_v where numero = 1)) ->> 'montant_en_plus')::numeric = 600));
select pg_temp.try('lecture directe du montant refusée', $$select montant_en_plus from avenants$$, 'permission denied');
select pg_temp.try('écriture directe refusée', $$update avenants set statut = 'signe'$$, 'permission denied');
select pg_temp.try('PDF de l''avenant n°1 enregistré à la création (version 1)', $$select register_rental_document('a1000000-0000-0000-0000-000000000001', 'avenant', (select id from avenants_v where numero = 1), 'aaaaaaaa-0000-0000-0000-000000000001/a1000000-0000-0000-0000-000000000001/avenant-1.pdf')$$);
select pg_temp.try('après le PDF (avant signature) : le créateur ne peut plus relire le prix', $$select avenant_for_document((select id from avenants_v where numero = 1))$$, 'avenant_not_found');
select pg_temp.try('signature au retour refusée avec un chemin d''une autre agence', $$select sign_avenant_at_return((select id from avenants_v limit 1), 'autre/x.png')$$, 'storage_path_invalid');
select pg_temp.try('signature au retour', $$select sign_avenant_at_return((select id from avenants_v limit 1), 'aaaaaaaa-0000-0000-0000-000000000001/sig.png')$$);
select pg_temp.ck('statut : signé au retour', (select statut = 'signe_au_retour' and signed_at is not null from avenants_v limit 1));
select pg_temp.try('signer deux fois est refusé', $$select sign_avenant_at_return((select id from avenants_v limit 1), 'aaaaaaaa-0000-0000-0000-000000000001/sig.png')$$, 'avenant_not_awaiting_signature');
-- présent + signature
select pg_temp.try('mode présent avec signature', $$select extend_rental('a1000000-0000-0000-0000-000000000001', timestamptz '2032-01-16 22:00+00', 'present', 'maintenant', 'aaaaaaaa-0000-0000-0000-000000000001/sig2.png')$$);
select pg_temp.ck('avenant n°2 signé tout de suite', (select statut = 'signe' and numero = 2 and paiement = 'maintenant' from avenants_v where numero = 2));
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a1');
select pg_temp.ck('propriétaire : voit le montant de l''avenant 1 (600)', (select montant_en_plus = 600 and amounts_visible from avenants_v where numero = 1));
-- documents
select pg_temp.as_user('00000000-0000-0000-0000-0000000000c1');
select pg_temp.try('document : chemin d''une autre location refusé', $$select register_rental_document('a1000000-0000-0000-0000-000000000001', 'avenant', (select id from avenants_v where numero = 1), 'aaaaaaaa-0000-0000-0000-000000000001/zzz/avenant.pdf')$$, 'storage_path_invalid');
select pg_temp.try('document : référence inconnue refusée', $$select register_rental_document('a1000000-0000-0000-0000-000000000001', 'avenant', gen_random_uuid(), 'aaaaaaaa-0000-0000-0000-000000000001/a1000000-0000-0000-0000-000000000001/avenant.pdf')$$, 'document_ref_invalid');
select pg_temp.try('document : avenant enregistré', $$select register_rental_document('a1000000-0000-0000-0000-000000000001', 'avenant', (select id from avenants_v where numero = 1), 'aaaaaaaa-0000-0000-0000-000000000001/a1000000-0000-0000-0000-000000000001/avenant.pdf')$$);
select pg_temp.ck('document : lisible par un membre, empreinte non lisible', (select count(*) >= 1 from rental_documents));
select pg_temp.try('document : empreinte non lisible directement', $$select pdf_sha256 from rental_documents$$, 'permission denied');
-- version signée : l'avenant n°1 a été signé au retour par Sara ; elle peut relire le prix une fois et enregistrer la version 2
select pg_temp.try('version signée : le prix est relisible une fois pour celui qui a fait signer', $$select avenant_for_document((select id from avenants_v where numero = 1))$$);
select pg_temp.try('version signée refusée pour un avenant non signé au retour (n°2 signé sur place)', $$select register_rental_document('a1000000-0000-0000-0000-000000000001', 'avenant', (select id from avenants_v where numero = 2), 'aaaaaaaa-0000-0000-0000-000000000001/a1000000-0000-0000-0000-000000000001/v2.pdf', true)$$, 'avenant_not_signed');
select pg_temp.try('version signée enregistrée (version 2)', $$select register_rental_document('a1000000-0000-0000-0000-000000000001', 'avenant', (select id from avenants_v where numero = 1), 'aaaaaaaa-0000-0000-0000-000000000001/a1000000-0000-0000-0000-000000000001/avenant-signe.pdf', true)$$);
select pg_temp.ck('les deux versions sont gardées (1 et 2)', (select count(*) = 2 and max(version) = 2 from rental_documents where kind = 'avenant' and ref_id = (select id from avenants_v where numero = 1)));
select pg_temp.try('une 2e version signée est refusée', $$select register_rental_document('a1000000-0000-0000-0000-000000000001', 'avenant', (select id from avenants_v where numero = 1), 'aaaaaaaa-0000-0000-0000-000000000001/a1000000-0000-0000-0000-000000000001/avenant-signe2.pdf', true)$$, 'document_already_superseded');
select pg_temp.try('après la version signée : plus de relecture du prix', $$select avenant_for_document((select id from avenants_v where numero = 1))$$, 'avenant_not_found');
reset role;
select pg_temp.ck('la clôture exige les avenants signés (déclencheur)', (select pg_get_functiondef('public.rentals_inspection_gate'::regproc) like '%avenant_signature_required%'));
select pg_temp.ck('journal : événement avenant_created présent avec auteur', (select count(*) = 2 from agency_audit_log where action = 'avenant_created' and actor_name = 'Sara Bennani'));

select case when ok then 'OK  ' else 'FAIL' end as r, name, case when ok then '' else detail end as detail from res order by n;
