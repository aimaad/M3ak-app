-- Tests SQL : export des contrats (migration 0143).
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
insert into agencies (id, nom, created_by) values ('aaaaaaaa-0000-0000-0000-000000000001', 'Agence A', '00000000-0000-0000-0000-0000000000a1'), ('bbbbbbbb-0000-0000-0000-000000000002', 'Agence B', '00000000-0000-0000-0000-0000000000d1');
insert into agency_members (agency_id, user_id, role, nom_complet) values
  ('aaaaaaaa-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000a1', 'owner', 'Karim Alaoui'),
  ('aaaaaaaa-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000b1', 'manager', 'Nadia Gérante'),
  ('aaaaaaaa-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000c1', 'employee', 'Sara Bennani'),
  ('bbbbbbbb-0000-0000-0000-000000000002', '00000000-0000-0000-0000-0000000000d1', 'owner', 'Autre');
insert into customers (id, agency_id, nom_complet, telephone) values ('c1000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'Client Un', '0661000001'), ('c2000000-0000-0000-0000-000000000002', 'bbbbbbbb-0000-0000-0000-000000000002', 'Client B', '0661000002');
insert into vehicles (id, agency_id, immatriculation, marque, modele, prix_jour, statut) values ('f1000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', '1-A-1', 'Dacia', 'Logan', 300, 'disponible'), ('f2000000-0000-0000-0000-000000000002', 'bbbbbbbb-0000-0000-0000-000000000002', '2-B-2', 'Kia', 'Rio', 300, 'disponible');
-- A1 en cours (contrat signé, PDF) ; A2 terminée il y a 30 jours (contrat signé SANS PDF) ; A3 terminée il y a 200 jours ; A4 annulée (contrat non signé) ; B1 autre agence
insert into rentals (id, agency_id, vehicle_id, customer_id, statut, numero, date_debut_prevue, date_fin_prevue, date_depart_reel, date_retour_reel, duree_jours, prix_jour_applique, sous_total, accessoires_total, prix_total, caution_montant) values
  ('a1000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'f1000000-0000-0000-0000-000000000001', 'c1000000-0000-0000-0000-000000000001', 'en_cours', 'RES-2026-00001', now() - interval '5 day', now() + interval '3 day', now() - interval '5 day', null, 8, 300, 2400, 0, 2400, 2000),
  ('a1000000-0000-0000-0000-000000000002', 'aaaaaaaa-0000-0000-0000-000000000001', 'f1000000-0000-0000-0000-000000000001', 'c1000000-0000-0000-0000-000000000001', 'terminee', 'RES-2026-00002', now() - interval '32 day', now() - interval '30 day', now() - interval '32 day', now() - interval '30 day', 2, 300, 600, 0, 600, 0),
  ('a1000000-0000-0000-0000-000000000003', 'aaaaaaaa-0000-0000-0000-000000000001', 'f1000000-0000-0000-0000-000000000001', 'c1000000-0000-0000-0000-000000000001', 'terminee', 'RES-2026-00003', now() - interval '202 day', now() - interval '200 day', now() - interval '202 day', now() - interval '200 day', 2, 300, 600, 0, 600, 0),
  ('a1000000-0000-0000-0000-000000000004', 'aaaaaaaa-0000-0000-0000-000000000001', 'f1000000-0000-0000-0000-000000000001', 'c1000000-0000-0000-0000-000000000001', 'annulee', 'RES-2026-00004', now() + interval '10 day', now() + interval '12 day', null, null, 2, 300, 600, 0, 600, 0),
  ('b1000000-0000-0000-0000-000000000001', 'bbbbbbbb-0000-0000-0000-000000000002', 'f2000000-0000-0000-0000-000000000002', 'c2000000-0000-0000-0000-000000000002', 'en_cours', 'RES-B-00001', now() - interval '2 day', now() + interval '2 day', now() - interval '2 day', null, 4, 300, 1200, 0, 1200, 0);
insert into contracts (id, agency_id, rental_id, numero, statut, customer_nom, vehicle_immatriculation, vehicle_marque, vehicle_modele, date_debut_prevue, date_fin_prevue, pdf_path, pdf_sha256, pdf_sealed_path) values
  ('c0000000-0000-0000-0000-0000000000a1', 'aaaaaaaa-0000-0000-0000-000000000001', 'a1000000-0000-0000-0000-000000000001', 'CTR-2026-00001', 'signe', 'Client Un', '1-A-1', 'Dacia', 'Logan', now() - interval '5 day', now() + interval '3 day',
    'aaaaaaaa-0000-0000-0000-000000000001/c0000000-0000-0000-0000-0000000000a1/contrat.pdf', repeat('a', 64), 'aaaaaaaa-0000-0000-0000-000000000001/c0000000-0000-0000-0000-0000000000a1/contrat.pdf'),
  ('c0000000-0000-0000-0000-0000000000a2', 'aaaaaaaa-0000-0000-0000-000000000001', 'a1000000-0000-0000-0000-000000000002', 'CTR-2026-00002', 'cloture', 'Client Un', '1-A-1', 'Dacia', 'Logan', now() - interval '32 day', now() - interval '30 day', null, null, null),
  ('c0000000-0000-0000-0000-0000000000a3', 'aaaaaaaa-0000-0000-0000-000000000001', 'a1000000-0000-0000-0000-000000000003', 'CTR-2026-00003', 'cloture', 'Client Un', '1-A-1', 'Dacia', 'Logan', now() - interval '202 day', now() - interval '200 day', 'aaaaaaaa-0000-0000-0000-000000000001/c0000000-0000-0000-0000-0000000000a3/contrat.pdf', repeat('b', 64), null),
  ('c0000000-0000-0000-0000-0000000000a4', 'aaaaaaaa-0000-0000-0000-000000000001', 'a1000000-0000-0000-0000-000000000004', 'CTR-2026-00004', 'pret_a_signer', 'Client Un', '1-A-1', 'Dacia', 'Logan', now() + interval '10 day', now() + interval '12 day', null, null, null),
  ('c0000000-0000-0000-0000-0000000000b1', 'bbbbbbbb-0000-0000-0000-000000000002', 'b1000000-0000-0000-0000-000000000001', 'CTR-2026-09999', 'signe', 'Client B', '2-B-2', 'Kia', 'Rio', now() - interval '2 day', now() + interval '2 day', 'bbbbbbbb-0000-0000-0000-000000000002/c0000000-0000-0000-0000-0000000000b1/contrat.pdf', repeat('c', 64), null);
insert into rental_documents (agency_id, rental_id, kind, ref_id, version, pdf_path, pdf_sha256) values
  ('aaaaaaaa-0000-0000-0000-000000000001', 'a1000000-0000-0000-0000-000000000001', 'avenant', 'e1000000-0000-0000-0000-000000000001', 1, 'aaaaaaaa-0000-0000-0000-000000000001/a1000000-0000-0000-0000-000000000001/avenant-v1.pdf', repeat('1', 64)),
  ('aaaaaaaa-0000-0000-0000-000000000001', 'a1000000-0000-0000-0000-000000000001', 'avenant', 'e1000000-0000-0000-0000-000000000001', 2, 'aaaaaaaa-0000-0000-0000-000000000001/a1000000-0000-0000-0000-000000000001/avenant-v2.pdf', repeat('2', 64)),
  ('aaaaaaaa-0000-0000-0000-000000000001', 'a1000000-0000-0000-0000-000000000001', 'receipt_payment', 'f1000000-0000-0000-0000-0000000000f1', 1, 'aaaaaaaa-0000-0000-0000-000000000001/a1000000-0000-0000-0000-000000000001/recu.pdf', null),
  ('aaaaaaaa-0000-0000-0000-000000000001', 'a1000000-0000-0000-0000-000000000002', 'receipt_deposit', 'f1000000-0000-0000-0000-0000000000f2', 1, 'aaaaaaaa-0000-0000-0000-000000000001/a1000000-0000-0000-0000-000000000002/caution.pdf', null);
set session_replication_role = origin;

set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a1');
select pg_temp.ck('propriétaire : contrats des 60 derniers jours = 2 (A1 en cours, A2 terminée) ; ni le contrat de 200 jours, ni le non signé, ni l''autre agence',
  (select count(*) = 2 and bool_and(kind = 'contract') and array_agg(contract_numero order by contract_numero) = array['CTR-2026-00001', 'CTR-2026-00002']
   from contracts_export_list('aaaaaaaa-0000-0000-0000-000000000001', now() - interval '60 day', now() + interval '1 day', array['contracts'])));
select pg_temp.ck('contrat signé SANS PDF stocké : listé, marqué manquant, sans bloquer l''export',
  (select count(*) = 1 and bool_and(missing and pdf_path is null) from contracts_export_list('aaaaaaaa-0000-0000-0000-000000000001', now() - interval '60 day', now() + interval '1 day', array['contracts']) where contract_numero = 'CTR-2026-00002'));
select pg_temp.ck('contrat avec PDF scellé : chemin, bucket et empreinte du serveur ; nom de fichier propre',
  (select bucket = 'contract-pdfs' and not missing and pdf_sha256 = repeat('a', 64) and file_name = 'contrats/CTR-2026-00001.pdf' and customer_name = 'Client Un' and plate = '1-A-1' from contracts_export_list('aaaaaaaa-0000-0000-0000-000000000001', now() - interval '60 day', now() + interval '1 day', array['contracts']) where contract_numero = 'CTR-2026-00001'));
select pg_temp.ck('avenants : toutes les versions (2), numéro du contrat de la location, noms de fichier différents',
  (select count(*) = 2 and count(distinct file_name) = 2 and bool_and(bucket = 'rental-documents' and contract_numero = 'CTR-2026-00001') from contracts_export_list('aaaaaaaa-0000-0000-0000-000000000001', now() - interval '60 day', now() + interval '1 day', array['avenants'])));
select pg_temp.ck('reçus : paiement et caution (2), dossier « recus/ »',
  (select count(*) = 2 and bool_and(file_name like 'recus/%') and array_agg(kind order by kind) = array['receipt_deposit', 'receipt_payment'] from contracts_export_list('aaaaaaaa-0000-0000-0000-000000000001', now() - interval '60 day', now() + interval '1 day', array['receipts'])));
select pg_temp.ck('les trois genres ensemble : 2 contrats + 2 avenants + 2 reçus = 6, noms de fichier uniques',
  (select count(*) = 6 and count(distinct file_name) = 6 from contracts_export_list('aaaaaaaa-0000-0000-0000-000000000001', now() - interval '60 day', now() + interval '1 day', array['contracts', 'avenants', 'receipts'])));
select pg_temp.ck('période ancienne (200 jours) : seulement le contrat de cette période',
  (select count(*) = 1 and bool_and(contract_numero = 'CTR-2026-00003') from contracts_export_list('aaaaaaaa-0000-0000-0000-000000000001', now() - interval '210 day', now() - interval '190 day', array['contracts'])));
select pg_temp.ck('genre par défaut : contrats seulement', (select count(*) = 2 from contracts_export_list('aaaaaaaa-0000-0000-0000-000000000001', now() - interval '60 day', now() + interval '1 day')));
select pg_temp.try('période de plus de 3 mois : refusée', $$select * from contracts_export_list('aaaaaaaa-0000-0000-0000-000000000001', now() - interval '4 month', now(), array['contracts'])$$, 'range_too_long');
select pg_temp.try('exactement 3 mois : acceptée', $$select * from contracts_export_list('aaaaaaaa-0000-0000-0000-000000000001', timestamptz '2026-01-01', timestamptz '2026-04-01', array['contracts'])$$);
select pg_temp.try('période à l''envers : refusée', $$select * from contracts_export_list('aaaaaaaa-0000-0000-0000-000000000001', now(), now() - interval '1 day', array['contracts'])$$, 'range_invalid');
select pg_temp.try('genre inconnu : refusé', $$select * from contracts_export_list('aaaaaaaa-0000-0000-0000-000000000001', now() - interval '10 day', now(), array['contrats', 'tout'])$$, 'kinds_invalid');
select pg_temp.try('autre agence demandée par le propriétaire de A : refusée', $$select * from contracts_export_list('bbbbbbbb-0000-0000-0000-000000000002', now() - interval '10 day', now(), array['contracts'])$$, 'export_forbidden');
select pg_temp.as_user('00000000-0000-0000-0000-0000000000b1');
select pg_temp.ck('gérant (voit les montants par défaut) : autorisé', (select count(*) = 2 from contracts_export_list('aaaaaaaa-0000-0000-0000-000000000001', now() - interval '60 day', now() + interval '1 day', array['contracts'])));
select pg_temp.as_user('00000000-0000-0000-0000-0000000000c1');
select pg_temp.try('employé sans droit sur les montants : refusé (côté serveur)', $$select * from contracts_export_list('aaaaaaaa-0000-0000-0000-000000000001', now() - interval '60 day', now() + interval '1 day', array['contracts'])$$, 'export_forbidden');
select pg_temp.try('employé : journalisation refusée aussi', $$select log_contracts_export('aaaaaaaa-0000-0000-0000-000000000001', now() - interval '60 day', now(), array['contracts'], 2, 1)$$, 'export_forbidden');
select pg_temp.as_user('00000000-0000-0000-0000-0000000000d1');
select pg_temp.try('autre agence : refusé', $$select * from contracts_export_list('aaaaaaaa-0000-0000-0000-000000000001', now() - interval '60 day', now() + interval '1 day', array['contracts'])$$, 'export_forbidden');
select pg_temp.ck('l''autre agence ne voit que son propre contrat', (select count(*) = 1 and bool_and(contract_numero = 'CTR-2026-09999') from contracts_export_list('bbbbbbbb-0000-0000-0000-000000000002', now() - interval '60 day', now() + interval '1 day', array['contracts'])));
reset role;
-- l'employé obtient le droit de voir les montants : il peut exporter
set session_replication_role = replica;
insert into agency_departure_policies (agency_id, employees_can_see_amounts) values ('aaaaaaaa-0000-0000-0000-000000000001', true) on conflict (agency_id) do update set employees_can_see_amounts = true;
set session_replication_role = origin;
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-0000000000c1');
select pg_temp.ck('employé AVEC le droit de voir les montants : autorisé', (select count(*) = 2 from contracts_export_list('aaaaaaaa-0000-0000-0000-000000000001', now() - interval '60 day', now() + interval '1 day', array['contracts'])));
select pg_temp.try('anonyme : refusé', $$reset role; set role anon; select * from contracts_export_list('aaaaaaaa-0000-0000-0000-000000000001', now() - interval '10 day', now(), array['contracts'])$$, 'permission denied');
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a1');
select pg_temp.try('propriétaire : note l''export dans l''historique', $$select log_contracts_export('aaaaaaaa-0000-0000-0000-000000000001', now() - interval '60 day', now(), array['contracts', 'avenants'], 4, 1)$$);
reset role;
select pg_temp.ck('historique : qui (Karim Alaoui), quoi (contract_exported), période et nombre de fichiers',
  (select count(*) = 1 and bool_and(actor_name = 'Karim Alaoui' and category = 'contract' and (details ->> 'files')::int = 4 and (details ->> 'missing')::int = 1 and details ->> 'from' is not null and details ->> 'to' is not null) from agency_audit_log where action = 'contract_exported'));
select pg_temp.ck('bucket « contract-exports » privé, sans lecture directe', (select not public from storage.buckets where id = 'contract-exports') and not exists (select 1 from pg_policies where schemaname = 'storage' and tablename = 'objects' and (coalesce(qual, '') || coalesce(with_check, '')) like '%contract-exports%'));

select case when ok then 'OK  ' else 'FAIL' end as r, name, case when ok then '' else detail end as detail from res order by n;
