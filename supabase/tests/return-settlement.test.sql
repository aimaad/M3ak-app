-- Tests SQL : partie 3 — retenue sur la caution calculée par le serveur, ajustements tracés, plafond, lignes incertaines, validation, notification (migration 0096).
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
insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000000a1', 'owner@x.test'), ('00000000-0000-0000-0000-0000000000a3', 'emp@x.test');
insert into agencies (id, nom, created_by) values ('aaaaaaaa-0000-0000-0000-000000000001', 'Agence A', '00000000-0000-0000-0000-0000000000a1');
insert into agency_members (agency_id, user_id, role, nom_complet) values
  ('aaaaaaaa-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000a1', 'owner', 'Owner'),
  ('aaaaaaaa-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000a3', 'employee', 'Employé');
insert into customers (id, agency_id, nom_complet, telephone) values ('c1000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'Client Un', '0661000001');
insert into vehicles (id, agency_id, immatriculation, marque, modele, prix_jour) values
  ('f1000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', '1-A-1', 'Dacia', 'Logan', 300),
  ('f1000000-0000-0000-0000-000000000002', 'aaaaaaaa-0000-0000-0000-000000000001', '2-A-1', 'Dacia', 'Sandero', 300),
  ('f1000000-0000-0000-0000-000000000003', 'aaaaaaaa-0000-0000-0000-000000000001', '3-A-1', 'Renault', 'Clio', 300);
insert into rentals (id, agency_id, vehicle_id, customer_id, statut, date_debut_prevue, date_fin_prevue, carburant_depart) values
  ('a1000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'f1000000-0000-0000-0000-000000000001', 'c1000000-0000-0000-0000-000000000001', 'en_cours', now() - interval '10 days', now() - interval '3 hours', 75),
  ('a1000000-0000-0000-0000-000000000002', 'aaaaaaaa-0000-0000-0000-000000000001', 'f1000000-0000-0000-0000-000000000002', 'c1000000-0000-0000-0000-000000000001', 'en_cours', now() - interval '20 days', now() + interval '1 day', null),
  ('a1000000-0000-0000-0000-000000000003', 'aaaaaaaa-0000-0000-0000-000000000001', 'f1000000-0000-0000-0000-000000000003', 'c1000000-0000-0000-0000-000000000001', 'en_cours', now() - interval '30 days', now() + interval '1 day', null);
insert into deposits (id, rental_id, agency_id, montant_bloque) values
  ('d0000000-0000-0000-0000-000000000001', 'a1000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 2000),
  ('d0000000-0000-0000-0000-000000000002', 'a1000000-0000-0000-0000-000000000002', 'aaaaaaaa-0000-0000-0000-000000000001', 2000);
-- Location 1 : départ complet (équipements, propreté, tabac), retour : carburant 4/8, cric manquant, très sale, tabac, en retard de 3 h
insert into inspections (id, agency_id, rental_id, vehicle_id, type, version, etat, statut, fuel_eighths, equipment, cleanliness_interior, smoke_odor) values
  ('12000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'a1000000-0000-0000-0000-000000000001', 'f1000000-0000-0000-0000-000000000001', 'depart', 2, 'signee', 'terminee', 6, '{"cric":"present","roue_secours":"present","extincteur":"present"}', 'propre', false),
  ('12000000-0000-0000-0000-000000000002', 'aaaaaaaa-0000-0000-0000-000000000001', 'a1000000-0000-0000-0000-000000000001', 'f1000000-0000-0000-0000-000000000001', 'retour', 2, 'analysee', 'terminee', 4, '{"cric":"missing","roue_secours":"present","extincteur":"present"}', 'tres_sale', true);
update inspections set started_at = now() where id = '12000000-0000-0000-0000-000000000002';
insert into inspection_findings (id, inspection_id, agency_id, zone, type, gravite, confidence, decision) values
  ('f0000000-0000-0000-0000-000000000001', '12000000-0000-0000-0000-000000000002', 'aaaaaaaa-0000-0000-0000-000000000001', 'portiere_arriere_droit', 'rayure', 'grave', 0.94, 'confirme'),
  ('f0000000-0000-0000-0000-000000000002', '12000000-0000-0000-0000-000000000002', 'aaaaaaaa-0000-0000-0000-000000000001', 'capot', 'bosse', 'leger', 0.9, 'ecarte'),
  ('f0000000-0000-0000-0000-000000000003', '12000000-0000-0000-0000-000000000002', 'aaaaaaaa-0000-0000-0000-000000000001', 'toit', 'tache', 'leger', 0.5, 'propose');
-- Location 2 : AUCUNE inspection de départ ; retour avec un dommage confirmé
insert into inspections (id, agency_id, rental_id, vehicle_id, type, version, etat, statut, fuel_eighths) values
  ('12000000-0000-0000-0000-000000000003', 'aaaaaaaa-0000-0000-0000-000000000001', 'a1000000-0000-0000-0000-000000000002', 'f1000000-0000-0000-0000-000000000002', 'retour', 2, 'analysee', 'terminee', 8);
insert into inspection_findings (id, inspection_id, agency_id, zone, type, gravite, confidence, decision) values
  ('f0000000-0000-0000-0000-000000000004', '12000000-0000-0000-0000-000000000003', 'aaaaaaaa-0000-0000-0000-000000000001', 'pare_brise', 'fissure', 'modere', 0.9, 'confirme');
-- Location 3 : retour sans dommage, à valider par un employé
insert into inspections (id, agency_id, rental_id, vehicle_id, type, version, etat, statut) values
  ('12000000-0000-0000-0000-000000000004', 'aaaaaaaa-0000-0000-0000-000000000001', 'a1000000-0000-0000-0000-000000000003', 'f1000000-0000-0000-0000-000000000003', 'retour', 2, 'brouillon', 'en_cours');
set session_replication_role = origin;

select pg_temp.ck('catégories de barème', public.damage_category('portiere_arriere_droit', 'rayure') = 'rayure' and public.damage_category('capot', 'bosse') = 'bosse'
  and public.damage_category('jante_avant_gauche', 'rayure') = 'jante' and public.damage_category('pare_brise', 'fissure') = 'pare_brise'
  and public.damage_category('retroviseur_droit', 'bosse') = 'retroviseur' and public.damage_category('tableau_de_bord', 'tache') = 'interieur');

-- Ce scénario est celui d'avant : l'employé ne valide pas la retenue (réglage désactivé) ; l'employé qui valide est dans retenue-employe.test.sql.
insert into agency_departure_policies (agency_id, inspection_depart_mode, inspection_retour_mode, employees_can_collect, employees_can_validate_retenue) values ('aaaaaaaa-0000-0000-0000-000000000001', 'obligatoire', 'obligatoire', false, false);
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a3');
select pg_temp.try('employé : le calcul de la retenue lui est refusé', $$select public.compute_deposit_settlement('a1000000-0000-0000-0000-000000000001')$$, 'not_allowed');
select pg_temp.ck('employé : aucune ligne de retenue lisible', (select count(*) = 0 from deposit_settlement_lines));

-- ----- propriétaire : calcul
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a1');
create temp table sid (id uuid);
grant all on sid to authenticated;
insert into sid select public.compute_deposit_settlement('a1000000-0000-0000-0000-000000000001');
select pg_temp.ck('dommage confirmé : barème « rayure grave » = 800', (select amount = 800 and basis like 'tariff:%:rayure:grave:800:1:agency' and enabled from deposit_settlement_lines where kind = 'dommage' and settlement_id = (select id from sid)));
select pg_temp.ck('une détection écartée ou non décidée ne coûte rien', (select count(*) = 1 from deposit_settlement_lines where kind = 'dommage' and settlement_id = (select id from sid)));
select pg_temp.ck('carburant : 2/8 de 50 L = 12,5 L à 15 MAD', (select amount = 187.5 and basis = 'fuel:12.5:15.00' from deposit_settlement_lines where kind = 'carburant' and settlement_id = (select id from sid)));
select pg_temp.ck('retard : 3 h après la tolérance = 3 × 50', (select amount = 150 from deposit_settlement_lines where kind = 'retard' and settlement_id = (select id from sid)));
select pg_temp.ck('équipement présent au départ et manquant au retour : cric 300', (select amount = 300 and label = 'cric' from deposit_settlement_lines where kind = 'equipement' and settlement_id = (select id from sid)));
select pg_temp.ck('nettoyage « très sale » = 300', (select amount = 300 from deposit_settlement_lines where kind = 'nettoyage' and settlement_id = (select id from sid)));
select pg_temp.ck('odeur de tabac absente au départ = 300', (select amount = 300 from deposit_settlement_lines where kind = 'tabac' and settlement_id = (select id from sid)));
select pg_temp.ck('total 2 037,50 : retenu 2 000 (la caution), 37,50 à payer', (select total_retained = 2000 and total_returned = 0 and amount_due = 37.5 from deposit_settlements where id = (select id from sid)));
select pg_temp.ck('rejouer le calcul ne change rien (idempotent)', (select public.compute_deposit_settlement('a1000000-0000-0000-0000-000000000001') = (select id from sid)));

-- ----- ajustement : raison obligatoire, ancien montant conservé, plafond = caution
select pg_temp.try('ajuster sans raison est refusé', $$select public.adjust_settlement_line((select id from deposit_settlement_lines where kind = 'dommage' and settlement_id = (select id from sid)), 700, '')$$, 'reason_text_required');
select pg_temp.try('ajuster avec une raison', $$select public.adjust_settlement_line((select id from deposit_settlement_lines where kind = 'dommage' and settlement_id = (select id from sid)), 700, 'dommage contesté par le client')$$);
select pg_temp.ck('l''ancien montant et la raison sont conservés', (select adjusted_from = 800 and amount = 700 and adjust_reason = 'dommage contesté par le client' and adjust_reason_code = 'autre' and adjusted_by = '00000000-0000-0000-0000-0000000000a1' from deposit_settlement_lines where kind = 'dommage' and settlement_id = (select id from sid)));
select pg_temp.ck('après l''ajustement : retenu 1 937,50, à restituer 62,50, rien à payer', (select total_retained = 1937.5 and total_returned = 62.5 and amount_due = 0 from deposit_settlements where id = (select id from sid)));
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a3');
select pg_temp.try('employé : ajuster une ligne est refusé', $$select public.adjust_settlement_line((select id from deposit_settlement_lines limit 1), 1, 'test')$$, 'line_not_found');

-- ----- sans inspection de départ : lignes de dommage incertaines et désactivées
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a1');
create temp table sid2 (id uuid);
grant all on sid2 to authenticated;
insert into sid2 select public.compute_deposit_settlement('a1000000-0000-0000-0000-000000000002');
select pg_temp.ck('sans départ : la ligne de dommage est incertaine et désactivée par défaut', (select uncertain and not enabled and amount = 1000 from deposit_settlement_lines where kind = 'dommage' and settlement_id = (select id from sid2)));
select pg_temp.ck('sans départ : la retenue ne compte pas la ligne désactivée', (select total_retained = 0 and total_returned = 2000 and departure_missing from deposit_settlements where id = (select id from sid2)));
select pg_temp.try('activer une ligne incertaine exige une raison', $$select public.set_settlement_line_enabled((select id from deposit_settlement_lines where kind = 'dommage' and settlement_id = (select id from sid2)), true, '')$$, 'enable_reason_required');
select pg_temp.try('le propriétaire active la ligne avec une raison tracée', $$select public.set_settlement_line_enabled((select id from deposit_settlement_lines where kind = 'dommage' and settlement_id = (select id from sid2)), true, 'photos du client à la remise')$$);
select pg_temp.ck('la ligne activée est comptée', (select total_retained = 1000 and total_returned = 1000 from deposit_settlements where id = (select id from sid2)));

-- ----- validation
select pg_temp.try('le client a vu les preuves (signature)', $$select public.sign_settlement((select id from sid), 'a/sig.json', repeat('a', 64))$$);
select pg_temp.try('valider : la restitution est enregistrée', $$select public.validate_settlement((select id from sid))$$);
select pg_temp.ck('caution : retenue 1 937,50, restituée 62,50, statut « partiellement retenue »', (select montant_retenu = 1937.5 and montant_restitue = 62.5 and statut = 'partiellement_retenue' from deposits_v where id = 'd0000000-0000-0000-0000-000000000001'));
select pg_temp.ck('aucun reste à payer : aucun paiement dû créé', (select count(*) = 0 from payments_v where rental_id = 'a1000000-0000-0000-0000-000000000001' and statut = 'en_attente'));
select pg_temp.try('une retenue validée ne se modifie plus', $$select public.adjust_settlement_line((select id from deposit_settlement_lines where kind = 'dommage' and settlement_id = (select id from sid)), 10, 'trop tard')$$, 'settlement_validated');
select pg_temp.try('et ne se valide pas deux fois', $$select public.validate_settlement((select id from sid))$$, 'settlement_validated');
select pg_temp.try('recalculer une retenue validée est refusé', $$select public.compute_deposit_settlement('a1000000-0000-0000-0000-000000000001', true)$$, 'settlement_validated');

-- ----- rapport de retour : chemin enregistré, scellé une fois, jamais modifié (même après validation)
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a3');
select pg_temp.try('rapport : l''employé ne peut pas enregistrer le chemin', $$select public.set_settlement_report((select id from sid), 'aaaaaaaa-0000-0000-0000-000000000001/settlements/r.pdf')$$, 'not_allowed');
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a1');
select pg_temp.try('rapport : un chemin d''une autre agence est refusé', $$select public.set_settlement_report((select id from sid), 'bbbbbbbb-0000-0000-0000-000000000002/r.pdf')$$, 'report_path_invalid');
select pg_temp.try('rapport : le responsable enregistre le chemin (même après la validation de la retenue)', $$select public.set_settlement_report((select id from sid), 'aaaaaaaa-0000-0000-0000-000000000001/settlements/r.pdf')$$);
reset role;
update deposit_settlements set report_sha256 = repeat('b', 64) where id = (select id from sid);
select pg_temp.ck('rapport : le serveur scelle l''empreinte et pose la date', (select report_sha256 = repeat('b', 64) and report_sealed_at is not null from deposit_settlements where id = (select id from sid)));
select pg_temp.try('rapport : l''empreinte scellée ne change plus', $$update deposit_settlements set report_sha256 = repeat('c', 64) where id = (select id from sid)$$, 'report_seal_immutable');
select pg_temp.try('rapport : le chemin scellé ne change plus', $$update deposit_settlements set report_path = 'autre.pdf' where id = (select id from sid)$$, 'report_seal_immutable');
select pg_temp.try('retenue validée : les montants ne changent toujours pas', $$update deposit_settlements set total_retained = 1 where id = (select id from sid)$$, 'settlement_validated');
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a3');

-- ----- constat d'un employé : le propriétaire est prévenu, sans montant
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a3');
update inspections set etat = 'analysee' where id = '12000000-0000-0000-0000-000000000004';
select pg_temp.try('l''employé valide l''état du retour', $$select public.validate_inspection_state('12000000-0000-0000-0000-000000000004')$$);
reset role;
select pg_temp.ck('le propriétaire reçoit une notification « retenue à valider » (et pas l''employé)', (select count(*) = 1 from notifications where kind = 'settlement_pending' and recipient_id = '00000000-0000-0000-0000-0000000000a1')
  and (select count(*) = 0 from notifications where kind = 'settlement_pending' and recipient_id = '00000000-0000-0000-0000-0000000000a3'));

select case when ok then 'OK  ' else 'FAIL' end as r, name, case when ok then '' else detail end as detail from res order by n;
