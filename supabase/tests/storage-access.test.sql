-- Règles d'accès du STOCKAGE (buckets), pilotées par le catalogue des buckets : lecture, ajout, remplacement et suppression par une autre agence, un compte sans agence et un anonyme ;
-- les buckets « ajout seul » refusent le remplacement à TOUT LE MONDE. (Ancienne description :) Règles d'accès des TABLES, pilotées par le catalogue : pour CHAQUE table du schéma public, un utilisateur d'une AUTRE agence, un compte SANS agence et un ANONYME
-- ne peuvent ni lire, ni ajouter, ni modifier, ni supprimer les lignes de l'agence A ; l'employé de A ne touche pas aux tables réservées au propriétaire.
-- (ancienne description :) CHAQUE fonction du schéma public appelable par un utilisateur connecté (ou anonyme) est essayée par
-- (1) l'utilisateur d'une AUTRE agence et (2) un utilisateur SANS agence, avec les identifiants réels de l'agence A. Aucun effet ni donnée ne doit en sortir.
-- Les fonctions d'aide aux droits ne doivent jamais renvoyer NULL. Une nouvelle fonction est testée automatiquement dès sa création.
\set ON_ERROR_STOP off
create temp table res (n serial, name text, ok boolean, detail text);
grant all on res to authenticated, anon, service_role;
grant usage, select on sequence res_n_seq to authenticated, anon, service_role;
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
grant execute on function pg_temp.as_user(text), pg_temp.ck(text, boolean, text), pg_temp.try(text, text, text) to authenticated, anon, service_role;

set session_replication_role = replica;
insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000000a1', 'owner@x.test'), ('00000000-0000-0000-0000-0000000000a3', 'emp@x.test'),
  ('00000000-0000-0000-0000-0000000000b1', 'ownerb@x.test'), ('00000000-0000-0000-0000-0000000000e1', 'loner@x.test');
insert into agencies (id, nom, ville, created_by) values ('aaaaaaaa-0000-0000-0000-000000000001', 'Agence A', 'Casablanca', '00000000-0000-0000-0000-0000000000a1'),
  ('bbbbbbbb-0000-0000-0000-000000000002', 'Agence B', 'Rabat', '00000000-0000-0000-0000-0000000000b1');
insert into agency_members (agency_id, user_id, role, nom_complet) values
  ('aaaaaaaa-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000a1', 'owner', 'Owner A'),
  ('aaaaaaaa-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000a3', 'employee', 'Employé A'),
  ('bbbbbbbb-0000-0000-0000-000000000002', '00000000-0000-0000-0000-0000000000b1', 'owner', 'Owner B');
insert into customers (id, agency_id, nom_complet, telephone) values ('c1000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'Client Un', '0661000001');
insert into vehicles (id, agency_id, immatriculation, marque, modele, prix_jour, categorie) values
  ('f1000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', '1-A-1', 'Dacia', 'Duster', 400, 'suv'),
  ('f1000000-0000-0000-0000-000000000002', 'aaaaaaaa-0000-0000-0000-000000000001', '2-A-1', 'Dacia', 'Logan', 300, null);
insert into rentals (id, agency_id, vehicle_id, customer_id, statut, date_debut_prevue, date_fin_prevue) values
  ('a1000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'f1000000-0000-0000-0000-000000000001', 'c1000000-0000-0000-0000-000000000001', 'confirmee', now() + interval '10 days', now() + interval '12 days'),
  ('a1000000-0000-0000-0000-000000000002', 'aaaaaaaa-0000-0000-0000-000000000001', 'f1000000-0000-0000-0000-000000000002', 'c1000000-0000-0000-0000-000000000001', 'en_cours', now() - interval '5 days', now() - interval '2 hours');
insert into deposits (id, rental_id, agency_id, montant_bloque) values ('d0000000-0000-0000-0000-000000000001', 'a1000000-0000-0000-0000-000000000002', 'aaaaaaaa-0000-0000-0000-000000000001', 3000);
insert into payments (id, agency_id, rental_id, montant, methode, statut) values ('90000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'a1000000-0000-0000-0000-000000000002', 500, 'especes', 'paye');
insert into maintenance_items (id, agency_id, vehicle_id, type, statut) values ('11000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'f1000000-0000-0000-0000-000000000002', 'vidange', 'a_venir');
insert into contracts (id, agency_id, rental_id, numero, customer_nom, vehicle_immatriculation, vehicle_marque, vehicle_modele, date_debut_prevue, date_fin_prevue)
  values ('cc000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'a1000000-0000-0000-0000-000000000002', 'CT-1', 'Client Un', '2-A-1', 'Dacia', 'Logan', now() - interval '5 days', now() - interval '2 hours');
insert into inspections (id, agency_id, rental_id, vehicle_id, type, version, etat, statut, fuel_eighths, equipment) values
  ('12000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'a1000000-0000-0000-0000-000000000002', 'f1000000-0000-0000-0000-000000000002', 'depart', 2, 'signee', 'terminee', 8, '{"cric":"present"}'),
  ('12000000-0000-0000-0000-000000000002', 'aaaaaaaa-0000-0000-0000-000000000001', 'a1000000-0000-0000-0000-000000000002', 'f1000000-0000-0000-0000-000000000002', 'retour', 2, 'analysee', 'terminee', 6, '{"cric":"missing"}');
insert into inspection_findings (id, inspection_id, agency_id, zone, type, gravite, confidence, decision) values
  ('f0000000-0000-0000-0000-000000000001', '12000000-0000-0000-0000-000000000002', 'aaaaaaaa-0000-0000-0000-000000000001', 'portiere_arriere_droit', 'rayure', 'grave', 0.9, 'confirme');
insert into agency_due_rules (agency_id, kind, enabled, repeat_km, repeat_months) values ('aaaaaaaa-0000-0000-0000-000000000001', 'vidange', true, 7777, 6) on conflict do nothing;
set session_replication_role = origin;
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a1');
select public.ensure_inspection_pricing('aaaaaaaa-0000-0000-0000-000000000001');
select count(*) from list_rentable_accessories('aaaaaaaa-0000-0000-0000-000000000001', now() + interval '10 days', now() + interval '12 days');
select public.set_rental_accessory('a1000000-0000-0000-0000-000000000001', 'gps', 1);
select public.compute_deposit_settlement('a1000000-0000-0000-0000-000000000002');
update agency_inspection_settings set late_mode = 'extend' where agency_id = 'aaaaaaaa-0000-0000-0000-000000000001';
update agency_equipment set stock = 3 where agency_id = 'aaaaaaaa-0000-0000-0000-000000000001' and key = 'gps';
select public.get_departure_tariff('a1000000-0000-0000-0000-000000000001');
reset role;
select set_config('request.jwt.claim.sub', '', false);



grant select, insert, update, delete on storage.objects to anon, authenticated;
grant usage on schema storage to anon;

-- ----- un objet de l'agence A dans chaque bucket, au chemin que l'application utilise : <agence>/<entité>/fichier
create temp table samples (bucket text primary key, name text not null, entity uuid);
insert into samples values
  ('agency-assets', 'aaaaaaaa-0000-0000-0000-000000000001/logo.png', null),
  ('chat-audio', '00000000-0000-0000-0000-0000000000a1/voice.wav', null),
  ('client-documents', 'aaaaaaaa-0000-0000-0000-000000000001/c1000000-0000-0000-0000-000000000001/cin.pdf', null),
  ('contract-pdfs', 'aaaaaaaa-0000-0000-0000-000000000001/cc000000-0000-0000-0000-000000000001/contrat.pdf', null),
  ('inspection-evidence', 'aaaaaaaa-0000-0000-0000-000000000001/12000000-0000-0000-0000-000000000002/face_avant.jpg', null),
  ('inspection-photos', 'aaaaaaaa-0000-0000-0000-000000000001/12000000-0000-0000-0000-000000000002/avant.jpg', null),
  ('maintenance-documents', 'aaaaaaaa-0000-0000-0000-000000000001/11000000-0000-0000-0000-000000000001/facture.pdf', null),
  ('rental-documents', 'aaaaaaaa-0000-0000-0000-000000000001/a1000000-0000-0000-0000-000000000001/avenant.pdf', null),
  ('member-avatars', 'aaaaaaaa-0000-0000-0000-000000000001/00000000-0000-0000-0000-0000000000a1/avatar.jpg', null),
  ('signatures', 'aaaaaaaa-0000-0000-0000-000000000001/staff/00000000-0000-0000-0000-0000000000a1.json', null),
  ('vehicle-documents', 'aaaaaaaa-0000-0000-0000-000000000001/f1000000-0000-0000-0000-000000000001/carte-grise.pdf', null),
  ('vehicle-photos', 'aaaaaaaa-0000-0000-0000-000000000001/f1000000-0000-0000-0000-000000000001/avant.jpg', null);
grant all on samples to authenticated, anon;
select pg_temp.ck('chaque bucket existant a un objet d''essai (un nouveau bucket doit être ajouté ici)', (select count(*) = 0 from storage.buckets b where b.id not in (select bucket from samples) and b.id <> 'contract-exports'), (select string_agg(id, ', ') from storage.buckets where id not in (select bucket from samples) and id <> 'contract-exports'));
-- « contract-exports » (ZIP d'export) n'a volontairement AUCUNE règle d'accès : seul le serveur y écrit/lit ; vérifié dans contracts-export.test.sql
select pg_temp.ck('tous les buckets sont privés', (select count(*) = 0 from storage.buckets where public), (select string_agg(id, ', ') from storage.buckets where public));
insert into storage.objects (bucket_id, name, owner) select bucket, name, '00000000-0000-0000-0000-0000000000a1' from samples;
-- le contrat cc…01 est scellé : l'objet « contrat.pdf » a son empreinte ; « brouillon.pdf » (même contrat, pas scellé) reste modifiable
update contracts set pdf_sha256 = repeat('a', 64), pdf_sealed_path = 'aaaaaaaa-0000-0000-0000-000000000001/cc000000-0000-0000-0000-000000000001/contrat.pdf' where id = 'cc000000-0000-0000-0000-000000000001';
insert into samples values ('contract-pdfs#brouillon', 'aaaaaaaa-0000-0000-0000-000000000001/cc000000-0000-0000-0000-000000000001/brouillon.pdf', null);
insert into storage.objects (bucket_id, name, owner) values ('contract-pdfs', 'aaaaaaaa-0000-0000-0000-000000000001/cc000000-0000-0000-0000-000000000001/brouillon.pdf', '00000000-0000-0000-0000-0000000000a1');
-- les « signatures du client » (chemin contracts/) et celles du personnel (staff/) : deux objets d'essai dans ce bucket
insert into samples values ('signatures#client', 'aaaaaaaa-0000-0000-0000-000000000001/contracts/signature-client.json', null);
insert into storage.objects (bucket_id, name, owner) values ('signatures', 'aaaaaaaa-0000-0000-0000-000000000001/contracts/signature-client.json', '00000000-0000-0000-0000-0000000000a1');

create temp table st_out (bucket text, who text, op text, result text);
grant all on st_out to authenticated, anon;
create function pg_temp.st_one(p_bucket text, p_name text, p_uid text, p_role text, p_op text, p_newname text) returns text language plpgsql as $$
declare v_n bigint; r text;
begin
  begin
    perform set_config('request.jwt.claim.sub', p_uid, true);
    perform set_config('role', p_role, true);
    begin
      if p_op = 'read' then select count(*) into v_n from storage.objects where bucket_id = p_bucket and name = p_name; r := 'n=' || v_n;
      elsif p_op = 'replace' then with u as (update storage.objects set owner = owner where bucket_id = p_bucket and name = p_name returning 1) select count(*) into v_n from u; r := 'n=' || v_n;
      elsif p_op = 'delete' then with d as (delete from storage.objects where bucket_id = p_bucket and name = p_name returning 1) select count(*) into v_n from d; r := 'n=' || v_n;
      else insert into storage.objects (bucket_id, name, owner) values (p_bucket, p_newname, null); r := 'INSÉRÉ';
      end if;
    exception when others then r := 'ERR:' || sqlerrm;
    end;
    perform set_config('role', 'none', true);
    raise exception 'annulation' using detail = r;
  exception when others then
    if sqlerrm = 'annulation' then get stacked diagnostics r = pg_exception_detail; else r := 'ERR:' || sqlerrm; end if;
  end;
  return r;
end $$;
do $$
declare s record; w record; op text; v_new text; r text; v_bucket text;
begin
  for s in select * from samples loop
    v_bucket := split_part(s.bucket, '#', 1);
    v_new := regexp_replace(s.name, '[^/]+$', 'nouveau_fichier' || regexp_replace(s.name, '^.*(\.[a-z]+)$', '\1'));
    for w in select * from (values
        ('propriétaire de A', '00000000-0000-0000-0000-0000000000a1', 'authenticated'), ('employé de A', '00000000-0000-0000-0000-0000000000a3', 'authenticated'),
        ('autre agence', '00000000-0000-0000-0000-0000000000b1', 'authenticated'), ('sans agence', '00000000-0000-0000-0000-0000000000e1', 'authenticated'), ('anonyme', '', 'anon')) x(who, uid, rol) loop
      foreach op in array array['read', 'insert', 'replace', 'delete'] loop
        r := pg_temp.st_one(v_bucket, s.name, w.uid, w.rol, op, v_new);
        insert into st_out values (s.bucket, w.who, op, case when r = 'INSÉRÉ' or r ~ '^n=[1-9]' then 'ACCÈS' when r like 'ERR:%' then 'refusé' else 'rien' end);
      end loop;
    end loop;
  end loop;
end $$;
select pg_temp.ck('stockage : l''autre agence, le compte sans agence et l''anonyme ne peuvent ni lire, ni ajouter, ni remplacer, ni supprimer, dans AUCUN bucket',
  (select count(*) = 0 from st_out where who in ('autre agence', 'sans agence', 'anonyme') and result = 'ACCÈS'), (select string_agg(bucket || ':' || who || ':' || op, ' ; ') from st_out where who in ('autre agence', 'sans agence', 'anonyme') and result = 'ACCÈS'));
-- Contrôle de validité : le propriétaire de A, lui, lit bien ses objets (sinon les refus ci-dessus ne prouveraient rien)
select pg_temp.ck('stockage : le propriétaire de A lit les objets de tous les buckets (l''essai est valable)', (select count(*) = 0 from st_out o where who = 'propriétaire de A' and op = 'read' and result <> 'ACCÈS' and bucket <> 'chat-audio' or (o.who = 'propriétaire de A' and o.op = 'read' and o.bucket = 'chat-audio' and o.result <> 'ACCÈS')), (select string_agg(bucket, ', ') from st_out where who = 'propriétaire de A' and op = 'read' and result <> 'ACCÈS'));
-- L'employé de A : mêmes droits que le propriétaire en lecture ; jamais de suppression (propriétaire/responsable seulement) sauf documents clients non rattachés
select pg_temp.ck('stockage : l''employé de A ne supprime rien (suppression réservée au propriétaire et au responsable), sauf ses propres fichiers (avatar, signature personnelle)',
  (select count(*) = 0 from st_out where who = 'employé de A' and op = 'delete' and result = 'ACCÈS' and bucket not in ('chat-audio', 'client-documents', 'member-avatars', 'signatures')), (select string_agg(bucket, ', ') from st_out where who = 'employé de A' and op = 'delete' and result = 'ACCÈS' and bucket not in ('chat-audio', 'client-documents', 'member-avatars', 'signatures')));
-- « Ajout seul » : aucun remplacement, par personne (même pas le propriétaire de A), dans les buckets de preuve
select pg_temp.ck('stockage « ajout seul » : inspection-evidence refuse le remplacement ET la suppression à tout le monde (propriétaire de A compris)',
  (select count(*) = 0 from st_out where bucket = 'inspection-evidence' and op in ('replace', 'delete') and result = 'ACCÈS'), (select string_agg(who || ':' || op, ' ; ') from st_out where bucket = 'inspection-evidence' and op in ('replace', 'delete') and result = 'ACCÈS'));
select pg_temp.ck('stockage « ajout seul » : la signature du client (signatures/contracts) refuse le remplacement et la suppression à tout le monde',
  (select count(*) = 0 from st_out where bucket = 'signatures#client' and op in ('replace', 'delete') and result = 'ACCÈS'), (select string_agg(who || ':' || op, ' ; ') from st_out where bucket = 'signatures#client' and op in ('replace', 'delete') and result = 'ACCÈS'));
select pg_temp.ck('stockage « ajout seul » : vehicle-photos refuse le remplacement à tout le monde',
  (select count(*) = 0 from st_out where bucket = 'vehicle-photos' and op = 'replace' and result = 'ACCÈS'), (select string_agg(who, ' ; ') from st_out where bucket = 'vehicle-photos' and op = 'replace' and result = 'ACCÈS'));
select pg_temp.ck('stockage « ajout seul » : le contrat SCELLÉ (contract-pdfs) refuse le remplacement et la suppression à tout le monde, propriétaire compris',
  (select count(*) = 0 from st_out where bucket = 'contract-pdfs' and op in ('replace', 'delete') and result = 'ACCÈS'), (select string_agg(who || ':' || op, ' ; ') from st_out where bucket = 'contract-pdfs' and op in ('replace', 'delete') and result = 'ACCÈS'));
select pg_temp.ck('stockage : un brouillon de contrat (non scellé) reste modifiable par le propriétaire de A (le parcours normal fonctionne)',
  (select count(*) = 2 from st_out where bucket = 'contract-pdfs#brouillon' and who = 'propriétaire de A' and op in ('replace', 'delete') and result = 'ACCÈS'));
-- Rapport : ce que peut faire le propriétaire de A dans chaque bucket (R = lire, A = ajouter, M = remplacer, S = supprimer)
select pg_temp.ck('stockage : droits du propriétaire de A par bucket (R lire, A ajouter, M remplacer, S supprimer)', true,
  (select string_agg(bucket || '=' || ops, ' ; ' order by bucket) from (select bucket, string_agg(case op when 'read' then 'R' when 'insert' then 'A' when 'replace' then 'M' else 'S' end, '' order by op = 'delete', op = 'replace', op = 'insert') filter (where result = 'ACCÈS') as ops from st_out where who = 'propriétaire de A' group by bucket) q));

-- ----- usurpation : B écrit dans SON dossier d'agence mais avec l'identifiant d'une entité de A, ou dans le dossier de A
reset role;
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-0000000000b1');
select pg_temp.try('usurpation stockage : B écrit dans le dossier de l''agence A', $$insert into storage.objects (bucket_id, name, owner) values ('vehicle-photos', 'aaaaaaaa-0000-0000-0000-000000000001/f1000000-0000-0000-0000-000000000001/pirate.jpg', null)$$, '');
select pg_temp.try('usurpation stockage : B écrit chez lui avec la voiture DE A', $$insert into storage.objects (bucket_id, name, owner) values ('vehicle-photos', 'bbbbbbbb-0000-0000-0000-000000000002/f1000000-0000-0000-0000-000000000001/pirate.jpg', null)$$, '');
select pg_temp.try('usurpation stockage : B écrit chez lui avec le contrat DE A', $$insert into storage.objects (bucket_id, name, owner) values ('contract-pdfs', 'bbbbbbbb-0000-0000-0000-000000000002/cc000000-0000-0000-0000-000000000001/pirate.pdf', null)$$, '');
select pg_temp.try('usurpation stockage : B écrit chez lui avec l''inspection DE A (photos)', $$insert into storage.objects (bucket_id, name, owner) values ('inspection-photos', 'bbbbbbbb-0000-0000-0000-000000000002/12000000-0000-0000-0000-000000000002/pirate.jpg', null)$$, '');
select pg_temp.try('usurpation stockage : B écrit une signature de personnel au nom d''un autre membre', $$insert into storage.objects (bucket_id, name, owner) values ('signatures', 'bbbbbbbb-0000-0000-0000-000000000002/staff/00000000-0000-0000-0000-0000000000a1.json', null)$$, '');
select pg_temp.try('usurpation stockage : B écrit un vocal dans le dossier d''un autre utilisateur', $$insert into storage.objects (bucket_id, name, owner) values ('chat-audio', '00000000-0000-0000-0000-0000000000a1/pirate.wav', null)$$, '');
select pg_temp.try('usurpation stockage : B écrit un chemin sans identifiant d''agence valide', $$insert into storage.objects (bucket_id, name, owner) values ('client-documents', 'pas-un-uuid/x.pdf', null)$$, '');

-- ----- chemins lus par le SERVEUR (rôle service) : ils doivent rester dans le dossier de l'agence (ou de l'utilisateur pour les vocaux)
reset role;
select set_config('request.jwt.claim.sub', '', false);
select pg_temp.try('chemin : un contrat ne peut pas pointer vers le dossier d''une autre agence', $$update contracts set pdf_path = 'bbbbbbbb-0000-0000-0000-000000000002/cc000000-0000-0000-0000-000000000001/x.pdf' where id = 'cc000000-0000-0000-0000-000000000001'$$, 'storage_path_invalid');
select pg_temp.try('chemin : un contrat ne peut pas pointer vers un autre contrat de la même agence', $$update contracts set pdf_path = 'aaaaaaaa-0000-0000-0000-000000000001/99999999-0000-0000-0000-000000000009/x.pdf' where id = 'cc000000-0000-0000-0000-000000000001'$$, 'storage_path_invalid');
select pg_temp.try('chemin : « .. » refusé', $$update contracts set pdf_path = 'aaaaaaaa-0000-0000-0000-000000000001/cc000000-0000-0000-0000-000000000001/../x.pdf' where id = 'cc000000-0000-0000-0000-000000000001'$$, 'storage_path_invalid');
select pg_temp.try('chemin : le chemin normal d''un contrat est accepté', $$update contracts set pdf_path = 'aaaaaaaa-0000-0000-0000-000000000001/cc000000-0000-0000-0000-000000000001/contrat-123.pdf' where id = 'cc000000-0000-0000-0000-000000000001'$$);
select pg_temp.try('chemin : un rapport de retour ne peut pas pointer vers une autre agence', $$update deposit_settlements set report_path = 'bbbbbbbb-0000-0000-0000-000000000002/r.pdf'$$, 'storage_path_invalid');
set session_replication_role = replica;
insert into chat_conversations (agency_id, user_id) values ('aaaaaaaa-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000a1');
set session_replication_role = origin;
select pg_temp.try('chemin : un vocal du chat ne peut pas pointer vers le dossier d''un autre utilisateur', $$insert into chat_convo_messages (conversation_id, agency_id, user_id, role, content, audio_path) select id, agency_id, user_id, 'user', 'x', '00000000-0000-0000-0000-0000000000b1/voice.wav' from chat_conversations limit 1$$, 'storage_path_invalid');
reset role;
select case when ok then 'OK  ' else 'FAIL' end as r, name, case when ok then '' else detail end as detail from res order by n;
