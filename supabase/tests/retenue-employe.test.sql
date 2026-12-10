-- Retenue sur la caution validée au comptoir (migration 0107) : l'employé accepte / modifie / retire chaque ligne avec une raison, signature du client, validation ; tout est tracé ;
-- le propriétaire est prévenu ; une fois la caution restituée, plus rien ne change. Réglage « Les employés peuvent valider la retenue ».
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
insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000000a1', 'owner@x.test'), ('00000000-0000-0000-0000-0000000000a2', 'resp@x.test'), ('00000000-0000-0000-0000-0000000000a3', 'emp@x.test'),
  ('00000000-0000-0000-0000-0000000000b1', 'ownerb@x.test');
insert into agencies (id, nom, ville, created_by) values ('aaaaaaaa-0000-0000-0000-000000000001', 'Agence A', 'Casablanca', '00000000-0000-0000-0000-0000000000a1'), ('bbbbbbbb-0000-0000-0000-000000000002', 'Agence B', 'Rabat', '00000000-0000-0000-0000-0000000000b1');
insert into agency_members (agency_id, user_id, role, nom_complet, prenom, nom) values
  ('aaaaaaaa-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000a1', 'owner', 'Owner A', 'Karim', 'Alaoui'),
  ('aaaaaaaa-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000a2', 'manager', 'Responsable', 'Salma', 'Idrissi'),
  ('aaaaaaaa-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000a3', 'employee', 'Ahmed Employé', 'Ahmed', 'Bennani'),
  ('bbbbbbbb-0000-0000-0000-000000000002', '00000000-0000-0000-0000-0000000000b1', 'owner', 'Owner B', 'Omar', 'Tazi');
insert into customers (id, agency_id, nom_complet, telephone) values ('c1000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'Client Un', '0661000001');
insert into vehicles (id, agency_id, immatriculation, marque, modele, prix_jour, categorie) select ('f1000000-0000-0000-0000-00000000000' || n)::uuid, 'aaaaaaaa-0000-0000-0000-000000000001', n || '-A-1', 'Dacia', 'Logan ' || n, 300, 'economique' from generate_series(1, 6) n;
-- Cinq locations en cours (n°1 à 5), caution 1 000 ; n°2 : caution 500 ; une retenue sans aucune modification (n°3)
insert into rentals (id, agency_id, vehicle_id, customer_id, statut, date_debut_prevue, date_fin_prevue, carburant_depart)
  select ('a1000000-0000-0000-0000-00000000000' || n)::uuid, 'aaaaaaaa-0000-0000-0000-000000000001', ('f1000000-0000-0000-0000-00000000000' || n)::uuid, 'c1000000-0000-0000-0000-000000000001', 'en_cours', now() - interval '5 days', now() + interval '1 day', 75 from generate_series(1, 5) n;
insert into deposits (id, rental_id, agency_id, montant_bloque) select ('d0000000-0000-0000-0000-00000000000' || n)::uuid, ('a1000000-0000-0000-0000-00000000000' || n)::uuid, 'aaaaaaaa-0000-0000-0000-000000000001', case n when 2 then 500 else 1000 end from generate_series(1, 5) n;
insert into inspections (id, agency_id, rental_id, vehicle_id, type, version, etat, statut, fuel_eighths, equipment)
  select ('12000000-0000-0000-0000-00000000000' || n)::uuid, 'aaaaaaaa-0000-0000-0000-000000000001', ('a1000000-0000-0000-0000-00000000000' || n)::uuid, ('f1000000-0000-0000-0000-00000000000' || n)::uuid, 'depart', 2, 'signee', 'terminee', 6, '{"cric":"present"}' from generate_series(1, 5) n;
insert into inspections (id, agency_id, rental_id, vehicle_id, type, version, etat, statut, fuel_eighths, equipment)
  select ('12000000-0000-0000-0000-0000000001' || lpad(n::text, 2, '0'))::uuid, 'aaaaaaaa-0000-0000-0000-000000000001', ('a1000000-0000-0000-0000-00000000000' || n)::uuid, ('f1000000-0000-0000-0000-00000000000' || n)::uuid, 'retour', 2, 'analysee', 'terminee', case n when 3 then 6 else 4 end, (case n when 3 then '{"cric":"present"}' else '{"cric":"missing"}' end)::jsonb from generate_series(1, 5) n;
update inspections set started_at = now() where type = 'retour';
insert into inspection_findings (id, inspection_id, agency_id, zone, type, gravite, confidence, decision)
  select ('f0000000-0000-0000-0000-00000000000' || n)::uuid, ('12000000-0000-0000-0000-0000000001' || lpad(n::text, 2, '0'))::uuid, 'aaaaaaaa-0000-0000-0000-000000000001', 'portiere_arriere_droit', 'rayure', 'grave', 0.9, 'confirme' from generate_series(1, 5) n where n in (1, 2);
set session_replication_role = origin;

create function pg_temp.rows_changed(p_sql text, p_uid text) returns text language plpgsql as $$
declare n bigint; r text;
begin
  begin
    perform set_config('request.jwt.claim.sub', p_uid, true);
    begin execute p_sql; get diagnostics n = row_count; r := 'n=' || n; exception when others then r := 'refusé'; end;
    raise exception 'annulation' using detail = r;
  exception when others then if sqlerrm = 'annulation' then get stacked diagnostics r = pg_exception_detail; else r := 'refusé'; end if; end;
  return r;
end $$;
create temp table sid (n int primary key, id uuid);
grant all on sid to authenticated, anon;
create temp table lines_of (n int, kind text, id uuid);
grant all on lines_of to authenticated;
set role authenticated;

-- ===== 1. Réglage par défaut (activé) : l'employé calcule et lit la retenue, avec la base de calcul de chaque ligne
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a3');
select pg_temp.ck('réglage par défaut : « les employés peuvent valider la retenue » est activé', (select public.can_validate_settlement('aaaaaaaa-0000-0000-0000-000000000001')));
insert into sid select 1, public.compute_deposit_settlement('a1000000-0000-0000-0000-000000000001');
insert into sid select 2, public.compute_deposit_settlement('a1000000-0000-0000-0000-000000000002');
insert into sid select 3, public.compute_deposit_settlement('a1000000-0000-0000-0000-000000000003');
select pg_temp.ck('employé : une ligne par élément (dommage, carburant, équipement manquant) avec sa base de calcul', (select count(*) = 3 and count(*) filter (where kind = 'dommage' and basis like 'tariff:portiere:rayure:grave:800:1:%' and amount = 800) = 1
  and count(*) filter (where kind = 'carburant' and basis = 'fuel:12.5:15.00' and amount = 187.5) = 1 and count(*) filter (where kind = 'equipement' and basis like 'equipment:cric:%' and amount = 300) = 1
  from deposit_settlement_lines l join deposit_settlements s on s.id = l.settlement_id where s.rental_id = 'a1000000-0000-0000-0000-000000000001'));
select pg_temp.ck('employé : total retenu 1 000 (la caution), à payer 287,50 ; rien à restituer', (select total_retained = 1000 and total_returned = 0 and amount_due = 287.5 from deposit_settlements where rental_id = 'a1000000-0000-0000-0000-000000000001'));
reset role; -- lecture hors utilisateur : l'employé ne relit plus les montants (0127)
select pg_temp.ck('employé : lit la caution de la location', (select montant_bloque = 1000 from deposits where rental_id = 'a1000000-0000-0000-0000-000000000001'));
set role authenticated;
insert into lines_of select 1, l.kind, l.id from deposit_settlement_lines l join deposit_settlements s on s.id = l.settlement_id where s.rental_id = 'a1000000-0000-0000-0000-000000000001';
insert into lines_of select 3, l.kind, l.id from deposit_settlement_lines l join deposit_settlements s on s.id = l.settlement_id where s.rental_id = 'a1000000-0000-0000-0000-000000000003';

-- ===== 2. Aucune écriture directe (ni l'employé, ni le propriétaire) : tout passe par les fonctions
select pg_temp.ck('employé : modifier un montant directement est impossible', pg_temp.rows_changed($$update deposit_settlement_lines set amount = 1$$, '00000000-0000-0000-0000-0000000000a3') in ('n=0', 'refusé'));
select pg_temp.ck('...aucune ligne n''a bougé', (select count(*) = 0 from deposit_settlement_lines where amount = 1));
select pg_temp.ck('employé : supprimer une ligne directement est impossible', pg_temp.rows_changed($$delete from deposit_settlement_lines$$, '00000000-0000-0000-0000-0000000000a3') in ('n=0', 'refusé'));
select pg_temp.ck('employé : écrire directement dans la retenue est impossible', pg_temp.rows_changed($$update deposit_settlements set total_retained = 0$$, '00000000-0000-0000-0000-0000000000a3') in ('n=0', 'refusé'));
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a1');
select pg_temp.ck('même le propriétaire ne modifie pas un montant directement (sans raison ni trace)', pg_temp.rows_changed($$update deposit_settlement_lines set amount = 1$$, '00000000-0000-0000-0000-0000000000a1') in ('n=0', 'refusé'));
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a3');
-- la caution : l'employé ne peut pas la gonfler avant la validation
select pg_temp.try('employé : gonfler la caution avant la validation est refusé', $$reset role; update deposits set montant_bloque = 9000 where rental_id = 'a1000000-0000-0000-0000-000000000001'; set role authenticated$$, 'deposit_locked');
reset role; -- lecture hors utilisateur : l'employé ne relit plus les montants (0127)
select pg_temp.ck('employé : le montant de la caution n''a pas bougé', (select montant_bloque = 1000 from deposits where rental_id = 'a1000000-0000-0000-0000-000000000001'), (select montant_bloque::text from deposits where rental_id = 'a1000000-0000-0000-0000-000000000001'));
set role authenticated;

-- ===== 3. Modifier / retirer : raison obligatoire, jamais au-dessus du calculé, tout tracé
select pg_temp.try('modifier sans raison : refusé', $$select public.settlement_line_action((select id from lines_of where n = 1 and kind = 'dommage'), 'adjust', 500, null, null)$$, 'reason_required');
select pg_temp.try('raison « autre » sans texte : refusé', $$select public.settlement_line_action((select id from lines_of where n = 1 and kind = 'dommage'), 'adjust', 500, 'autre', null)$$, 'reason_text_required');
select pg_temp.try('raison inconnue : refusée', $$select public.settlement_line_action((select id from lines_of where n = 1 and kind = 'dommage'), 'adjust', 500, 'parce que', null)$$, 'reason_required');
select pg_temp.try('un montant au-dessus du calculé est refusé (le client ne paie jamais plus)', $$select public.settlement_line_action((select id from lines_of where n = 1 and kind = 'dommage'), 'adjust', 801, 'geste_commercial', null)$$, 'amount_above_computed');
select pg_temp.try('un montant négatif est refusé', $$select public.settlement_line_action((select id from lines_of where n = 1 and kind = 'dommage'), 'adjust', -5, 'geste_commercial', null)$$, 'amount_invalid');
select pg_temp.try('une action inconnue est refusée', $$select public.settlement_line_action((select id from lines_of where n = 1 and kind = 'dommage'), 'supprimer', null, 'geste_commercial', null)$$, 'action_invalid');
select pg_temp.try('« client fidèle » : le dommage passe de 800 à 500', $$select public.settlement_line_action((select id from lines_of where n = 1 and kind = 'dommage'), 'adjust', 500, 'client_fidele', null)$$);
select pg_temp.ck('ancien montant, nouveau, raison, auteur et heure conservés sur la ligne', (select adjusted_from = 800 and amount = 500 and adjust_reason_code = 'client_fidele' and adjusted_by = '00000000-0000-0000-0000-0000000000a3' and adjusted_at is not null from deposit_settlement_lines where id = (select id from lines_of where n = 1 and kind = 'dommage')));
select pg_temp.try('« geste commercial » : le carburant est retiré', $$select public.settlement_line_action((select id from lines_of where n = 1 and kind = 'carburant'), 'remove', null, 'geste_commercial', null)$$);
select pg_temp.ck('ligne retirée : non comptée, marquée retirée avec sa raison', (select not enabled and removed and removed_reason_code = 'geste_commercial' and removed_by = '00000000-0000-0000-0000-0000000000a3' and amount = 187.5 from deposit_settlement_lines where id = (select id from lines_of where n = 1 and kind = 'carburant')));
select pg_temp.ck('totaux recalculés : retenu 800 (500 + 300), à restituer 200, rien à payer', (select total_retained = 800 and total_returned = 200 and amount_due = 0 from deposit_settlements where rental_id = 'a1000000-0000-0000-0000-000000000001'));
select pg_temp.try('remettre la ligne retirée', $$select public.settlement_line_action((select id from lines_of where n = 1 and kind = 'carburant'), 'restore', null, null, null)$$);
select pg_temp.ck('ligne remise : de nouveau comptée', (select enabled and not removed from deposit_settlement_lines where id = (select id from lines_of where n = 1 and kind = 'carburant')));
select pg_temp.try('et on la retire de nouveau', $$select public.settlement_line_action((select id from lines_of where n = 1 and kind = 'carburant'), 'remove', null, 'dommage_conteste', 'le client dit avoir fait le plein')$$);
select pg_temp.try('« Accepter » rend le montant calculé (800) à une ligne modifiée', $$select public.settlement_line_action((select id from lines_of where n = 1 and kind = 'dommage'), 'accept', null, null, null)$$);
select pg_temp.ck('...sans trace de modification sur la ligne', (select amount = 800 and adjusted_from is null and adjust_reason_code is null and enabled from deposit_settlement_lines where id = (select id from lines_of where n = 1 and kind = 'dommage')));
select pg_temp.try('et on la rabaisse de nouveau à 500', $$select public.settlement_line_action((select id from lines_of where n = 1 and kind = 'dommage'), 'adjust', 500, 'client_fidele', null)$$);
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a1');
select pg_temp.ck('journal inspection_audit : action, ancien montant, nouveau, raison, auteur (nom) et heure', (select count(*) = 6 and count(*) filter (where action = 'settlement_line_adjust' and (details ->> 'from')::numeric = 800 and (details ->> 'to')::numeric = 500 and details ->> 'reason_code' = 'client_fidele' and details ->> 'actor' = 'Ahmed Bennani' and actor_id = '00000000-0000-0000-0000-0000000000a3' and at is not null) = 2
   and count(*) filter (where action = 'settlement_line_remove' and details ->> 'reason_text' = 'le client dit avoir fait le plein') = 1 and count(*) filter (where action = 'settlement_line_restore') = 1 and count(*) filter (where action = 'settlement_line_accept') = 1
   from inspection_audit where inspection_id = '12000000-0000-0000-0000-000000000101' and action like 'settlement_line_%'), (select string_agg(action || ':' || coalesce(details::text, ''), ' ; ') from inspection_audit where inspection_id = '12000000-0000-0000-0000-000000000101' and action like 'settlement_line_%'));

-- ===== 4. La retenue ne dépasse jamais la caution
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a3');
select pg_temp.ck('caution de 500 : retenue plafonnée à 500, le reste (487,50) est « à payer »', (select (select public.compute_deposit_settlement('a1000000-0000-0000-0000-000000000002')) is not null)
  and (select total_retained = 500 and total_returned = 0 and amount_due = 787.5 from deposit_settlements where rental_id = 'a1000000-0000-0000-0000-000000000002'));

-- ===== 5. Validation : la signature du client est exigée ; l'employé valide ; le propriétaire est prévenu
select pg_temp.try('valider sans la signature du client : refusé', $$select public.validate_settlement((select id from sid where n = 1))$$, 'client_signature_required');
select pg_temp.try('l''employé enregistre la signature du client', $$select public.sign_settlement((select id from sid where n = 1), 'aaaaaaaa-0000-0000-0000-000000000001/signatures/r1.json', repeat('a', 64))$$);
select pg_temp.try('l''employé valide et restitue', $$select public.validate_settlement((select id from sid where n = 1))$$);
reset role; -- lecture hors utilisateur : l'employé ne relit plus les montants (0127)
select pg_temp.ck('la caution est mise à jour : retenu 800, restitué 200, « partiellement retenue »', (select montant_retenu = 800 and montant_restitue = 200 and statut = 'partiellement_retenue' from deposits where rental_id = 'a1000000-0000-0000-0000-000000000001'));
set role authenticated;
select pg_temp.ck('la retenue porte l''auteur et l''heure de validation', (select validated_by = '00000000-0000-0000-0000-0000000000a3' and validated_at is not null from deposit_settlements where rental_id = 'a1000000-0000-0000-0000-000000000001'));
reset role;
select pg_temp.ck('le propriétaire reçoit « Retenue validée par Ahmed » : montant 800, 2 lignes modifiées, −487,50 (300 de dommage + 187,50 de carburant), raison principale « client fidèle »',
  (select count(*) = 1 and bool_and(params ->> 'name' = 'Ahmed Bennani' and (params ->> 'amount')::numeric = 800 and (params ->> 'count')::int = 2 and (params ->> 'delta')::numeric = 487.5 and params ->> 'reason' = 'client_fidele') from notifications where kind = 'settlement_validated' and recipient_id = '00000000-0000-0000-0000-0000000000a1'),
  (select params::text from notifications where kind = 'settlement_validated' limit 1));
select pg_temp.ck('...et le responsable aussi, mais pas l''employé qui a validé', (select count(*) = 1 from notifications where kind = 'settlement_validated' and recipient_id = '00000000-0000-0000-0000-0000000000a2') and (select count(*) = 0 from notifications where kind like 'settlement_validated%' and recipient_id = '00000000-0000-0000-0000-0000000000a3'));
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a1');
select pg_temp.ck('journal inspection_audit : la validation est tracée', (select count(*) = 1 and bool_and((details ->> 'modified_lines')::int = 2 and details ->> 'actor' = 'Ahmed Bennani') from inspection_audit where inspection_id = '12000000-0000-0000-0000-000000000101' and action = 'settlement_validated'));
-- Retenue sans aucune modification : notification « sans modification »
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a3');
select pg_temp.try('retenue sans modification : signature puis validation par l''employé', $$select public.sign_settlement((select id from sid where n = 3), 'aaaaaaaa-0000-0000-0000-000000000001/signatures/r3.json', repeat('b', 64))$$);
select pg_temp.try('...validation', $$select public.validate_settlement((select id from sid where n = 3))$$);
reset role;
select pg_temp.ck('le propriétaire reçoit « Retenue validée par Ahmed : 0 MAD, aucune modification » (rien à retenir)', (select count(*) = 1 and bool_and((params ->> 'count')::int = 0 and (params ->> 'amount')::numeric = 0) from notifications where kind = 'settlement_validated_clean' and recipient_id = '00000000-0000-0000-0000-0000000000a1'));

set role authenticated;
-- ===== 6. Définitif : plus aucune modification, ni par l'employé ni par le propriétaire
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a3');
select pg_temp.try('définitif : l''employé ne modifie plus une ligne', $$select public.settlement_line_action((select id from lines_of where n = 1 and kind = 'dommage'), 'adjust', 100, 'geste_commercial', null)$$, 'settlement_validated');
select pg_temp.try('définitif : l''employé ne retire plus une ligne', $$select public.settlement_line_action((select id from lines_of where n = 1 and kind = 'dommage'), 'remove', null, 'geste_commercial', null)$$, 'settlement_validated');
select pg_temp.try('définitif : l''employé ne remet plus une ligne', $$select public.settlement_line_action((select id from lines_of where n = 1 and kind = 'carburant'), 'restore', null, null, null)$$, 'settlement_validated');
select pg_temp.try('définitif : pas de nouvelle validation', $$select public.validate_settlement((select id from sid where n = 1))$$, 'settlement_validated');
select pg_temp.try('définitif : pas de recalcul', $$select public.compute_deposit_settlement('a1000000-0000-0000-0000-000000000001', true)$$, 'settlement_validated');
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a1');
select pg_temp.try('définitif : le propriétaire ne modifie plus une ligne', $$select public.settlement_line_action((select id from lines_of where n = 1 and kind = 'dommage'), 'adjust', 100, 'geste_commercial', null)$$, 'settlement_validated');
select pg_temp.try('définitif : le propriétaire ne retire plus une ligne', $$select public.settlement_line_action((select id from lines_of where n = 1 and kind = 'dommage'), 'remove', null, 'client_fidele', null)$$, 'settlement_validated');
select pg_temp.try('définitif : l''ancienne fonction d''ajustement est elle aussi refusée', $$select public.adjust_settlement_line((select id from lines_of where n = 1 and kind = 'dommage'), 100, 'trop tard')$$, 'settlement_validated');
select pg_temp.try('définitif : la caution ne se modifie plus (propriétaire)', $$reset role; update deposits set montant_retenu = 0, statut = 'restituee' where rental_id = 'a1000000-0000-0000-0000-000000000001'; set role authenticated$$, 'deposit_final');
select pg_temp.try('définitif : le montant bloqué ne se modifie plus', $$reset role; update deposits set montant_bloque = 5000 where rental_id = 'a1000000-0000-0000-0000-000000000001'; set role authenticated$$, 'deposit_final');
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a3');
select pg_temp.try('définitif : la caution ne se modifie plus (employé)', $$reset role; update deposits set montant_restitue = 1000 where rental_id = 'a1000000-0000-0000-0000-000000000001'; set role authenticated$$, 'deposit_final');
reset role;
select pg_temp.try('définitif : même avec tous les droits, une ligne validée ne change pas', $$update deposit_settlement_lines set amount = 1 where id = (select id from lines_of where n = 1 and kind = 'dommage')$$, 'settlement_validated');
select pg_temp.try('définitif : même avec tous les droits, la retenue validée ne change pas', $$update deposit_settlements set total_retained = 1 where id = (select id from sid where n = 1)$$, 'settlement_validated');
select pg_temp.try('définitif : une ligne validée ne se supprime pas', $$delete from deposit_settlement_lines where id = (select id from lines_of where n = 1 and kind = 'dommage')$$, 'settlement_validated');
set role authenticated;

-- ===== 7. Autre agence et visiteur : rien
select pg_temp.as_user('00000000-0000-0000-0000-0000000000b1');
select pg_temp.ck('autre agence : ne lit ni retenue ni lignes', (select count(*) = 0 from deposit_settlements) and (select count(*) = 0 from deposit_settlement_lines));
select pg_temp.try('autre agence : ne calcule pas', $$select public.compute_deposit_settlement('a1000000-0000-0000-0000-000000000004')$$, 'not_allowed');
select pg_temp.try('autre agence : ne modifie pas une ligne', $$select public.settlement_line_action((select id from lines_of where n = 1 and kind = 'dommage'), 'adjust', 1, 'geste_commercial', null)$$, 'not_allowed');
select pg_temp.try('autre agence : ne valide pas', $$select public.validate_settlement((select id from sid where n = 2))$$, 'not_allowed');

-- ===== 7b. Le réglage : propriétaire seulement
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a3');
select pg_temp.try('réglage : l''employé ne peut pas le changer', $$select public.set_employees_can_validate_retenue('aaaaaaaa-0000-0000-0000-000000000001', false)$$, 'not_allowed');
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a2');
select pg_temp.try('réglage : le responsable ne peut pas le changer', $$select public.set_employees_can_validate_retenue('aaaaaaaa-0000-0000-0000-000000000001', false)$$, 'not_allowed');
select pg_temp.as_user('00000000-0000-0000-0000-0000000000b1');
select pg_temp.try('réglage : une autre agence ne peut pas le changer', $$select public.set_employees_can_validate_retenue('aaaaaaaa-0000-0000-0000-000000000001', false)$$, 'not_allowed');
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a1');
select pg_temp.try('réglage : le propriétaire le désactive', $$select public.set_employees_can_validate_retenue('aaaaaaaa-0000-0000-0000-000000000001', false)$$);
select pg_temp.ck('réglage : la ligne de règles est créée avec les valeurs actuelles (obligatoire au départ et au retour, rien d''autre ne change)', (select not employees_can_validate_retenue and inspection_depart_mode = 'obligatoire' and inspection_retour_mode = 'obligatoire' and not employees_can_collect from agency_departure_policies where agency_id = 'aaaaaaaa-0000-0000-0000-000000000001'));
select pg_temp.try('réglage : le propriétaire le réactive', $$select public.set_employees_can_validate_retenue('aaaaaaaa-0000-0000-0000-000000000001', true)$$);
select pg_temp.ck('réglage : réactivé', (select public.can_validate_settlement('aaaaaaaa-0000-0000-0000-000000000001')));
reset role;
delete from agency_departure_policies where agency_id = 'aaaaaaaa-0000-0000-0000-000000000001';
set role authenticated;

-- ===== 8. Réglage désactivé : l'employé fait le constat, le propriétaire valide (comportement d'avant)
reset role;
select set_config('request.jwt.claim.sub', '', false);
insert into agency_departure_policies (agency_id, inspection_depart_mode, inspection_retour_mode, employees_can_collect, employees_can_validate_retenue) values ('aaaaaaaa-0000-0000-0000-000000000001', 'obligatoire', 'obligatoire', false, false)
  on conflict (agency_id) do update set employees_can_validate_retenue = false;
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a3');
select pg_temp.ck('réglage désactivé : l''employé ne peut plus valider', not (select public.can_validate_settlement('aaaaaaaa-0000-0000-0000-000000000001')));
select pg_temp.try('réglage désactivé : l''employé ne calcule pas', $$select public.compute_deposit_settlement('a1000000-0000-0000-0000-000000000004')$$, 'not_allowed');
select pg_temp.ck('réglage désactivé : l''employé ne lit plus les lignes de retenue', (select count(*) = 0 from deposit_settlement_lines) and (select count(*) = 0 from deposit_settlements));
select pg_temp.try('réglage désactivé : l''employé ne modifie pas une ligne', $$select public.settlement_line_action((select id from deposit_settlement_lines limit 1), 'adjust', 1, 'geste_commercial', null)$$, 'line_not_found');
select pg_temp.try('réglage désactivé : l''employé ne valide pas', $$select public.validate_settlement((select id from sid where n = 2))$$, 'not_allowed');
select pg_temp.try('réglage désactivé : l''employé ne signe pas', $$select public.sign_settlement((select id from sid where n = 2), 'aaaaaaaa-0000-0000-0000-000000000001/signatures/x.json', repeat('c', 64))$$, 'not_allowed');
-- Constat de retour d'un employé : « retenue à valider » seulement quand il ne peut pas valider lui-même
reset role;
update inspections set etat = 'brouillon', statut = 'en_cours' where id = '12000000-0000-0000-0000-000000000104';
select set_config('request.jwt.claim.sub', '', false);
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a3');
select public.validate_inspection_state('12000000-0000-0000-0000-000000000104');
reset role;
select pg_temp.ck('réglage désactivé : le propriétaire est prévenu « retenue à valider »', (select count(*) = 1 from notifications where kind = 'settlement_pending' and recipient_id = '00000000-0000-0000-0000-0000000000a1'));
update agency_departure_policies set employees_can_validate_retenue = true where agency_id = 'aaaaaaaa-0000-0000-0000-000000000001';
update inspections set etat = 'brouillon', statut = 'en_cours' where id = '12000000-0000-0000-0000-000000000105';
select set_config('request.jwt.claim.sub', '', false);
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a3');
select public.validate_inspection_state('12000000-0000-0000-0000-000000000105');
reset role;
select pg_temp.ck('réglage activé : pas de « retenue à valider » (le propriétaire est prévenu à la validation)', (select count(*) = 0 from notifications where kind = 'settlement_pending' and link_id = 'a1000000-0000-0000-0000-000000000005'));

set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a1');
-- ===== 9. Le propriétaire valide lui-même, avec les mêmes écrans ; le responsable aussi (le propriétaire est alors prévenu)
select pg_temp.try('propriétaire : calcule', $$select public.compute_deposit_settlement('a1000000-0000-0000-0000-000000000004')$$);
select pg_temp.ck('propriétaire : lit les lignes', (select count(*) > 0 from deposit_settlement_lines l join deposit_settlements s on s.id = l.settlement_id where s.rental_id = 'a1000000-0000-0000-0000-000000000004'));
select pg_temp.try('propriétaire : signature', $$select public.sign_settlement((select id from deposit_settlements where rental_id = 'a1000000-0000-0000-0000-000000000004'), 'aaaaaaaa-0000-0000-0000-000000000001/signatures/r4.json', repeat('d', 64))$$);
select pg_temp.try('propriétaire : valide', $$select public.validate_settlement((select id from deposit_settlements where rental_id = 'a1000000-0000-0000-0000-000000000004'))$$);
reset role;
select pg_temp.ck('le propriétaire qui valide ne se prévient pas lui-même (seul le responsable reçoit l''alerte)', (select count(*) = 0 from notifications where link_id = 'a1000000-0000-0000-0000-000000000004' and kind like 'settlement_validated%' and recipient_id = '00000000-0000-0000-0000-0000000000a1')
  and (select count(*) = 1 from notifications where link_id = 'a1000000-0000-0000-0000-000000000004' and kind like 'settlement_validated%' and recipient_id = '00000000-0000-0000-0000-0000000000a2'));

reset role;
select case when ok then 'OK  ' else 'FAIL' end as r, name, case when ok then '' else detail end as detail from res order by n;
