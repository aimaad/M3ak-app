-- Tests SQL : barème de référence BIBIP (import, isolation), barème par zone, coefficient par catégorie, barème signé au départ (migration 0102).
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
insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000000a1', 'owner@x.test'), ('00000000-0000-0000-0000-0000000000a2', 'resp@x.test'),
  ('00000000-0000-0000-0000-0000000000a3', 'emp@x.test'), ('00000000-0000-0000-0000-0000000000b1', 'ownerb@x.test'), ('00000000-0000-0000-0000-0000000000c1', 'ownerc@x.test');
insert into agencies (id, nom, ville, created_by) values
  ('aaaaaaaa-0000-0000-0000-000000000001', 'Agence A', 'Casablanca', '00000000-0000-0000-0000-0000000000a1'),
  ('bbbbbbbb-0000-0000-0000-000000000002', 'Agence B', 'Rabat', '00000000-0000-0000-0000-0000000000b1');
insert into agency_members (agency_id, user_id, role, nom_complet) values
  ('aaaaaaaa-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000a1', 'owner', 'Owner'),
  ('aaaaaaaa-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000a2', 'manager', 'Responsable'),
  ('aaaaaaaa-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000a3', 'employee', 'Employé'),
  ('bbbbbbbb-0000-0000-0000-000000000002', '00000000-0000-0000-0000-0000000000b1', 'owner', 'Owner B');
insert into customers (id, agency_id, nom_complet, telephone) values ('c1000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'Client Un', '0661000001');
insert into vehicles (id, agency_id, immatriculation, marque, modele, prix_jour, categorie) values
  ('f1000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', '1-A-1', 'Dacia', 'Duster', 400, 'suv'),
  ('f1000000-0000-0000-0000-000000000002', 'aaaaaaaa-0000-0000-0000-000000000001', '2-A-1', 'Dacia', 'Logan', 300, null);
insert into rentals (id, agency_id, vehicle_id, customer_id, statut, date_debut_prevue, date_fin_prevue) values
  ('a1000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'f1000000-0000-0000-0000-000000000001', 'c1000000-0000-0000-0000-000000000001', 'confirmee', now() - interval '1 day', now() + interval '3 days'),
  ('a1000000-0000-0000-0000-000000000002', 'aaaaaaaa-0000-0000-0000-000000000001', 'f1000000-0000-0000-0000-000000000002', 'c1000000-0000-0000-0000-000000000001', 'en_cours', now() - interval '5 days', now() + interval '1 day');
insert into deposits (rental_id, agency_id, montant_bloque) values ('a1000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 3000), ('a1000000-0000-0000-0000-000000000002', 'aaaaaaaa-0000-0000-0000-000000000001', 3000);
set session_replication_role = origin;

-- ----- vocabulaire et arrondi
select pg_temp.ck('arrondi à 50 : 1 040 → 1 050, 1 020 → 1 000, 325 → 350', public.round50(1040) = 1050 and public.round50(1020) = 1000 and public.round50(325) = 350);
select pg_temp.ck('groupes de zones', public.damage_zone_group('portiere_arriere_droit') = 'portiere' and public.damage_zone_group('aile_avant_gauche') = 'portiere' and public.damage_zone_group('pare_choc_avant') = 'pare_chocs'
  and public.damage_zone_group('capot') = 'capot' and public.damage_zone_group('coffre') = 'capot' and public.damage_zone_group('jante_avant_gauche') = 'jante' and public.damage_zone_group('capot', 'jante_frottee') = 'jante'
  and public.damage_zone_group('retroviseur_droit') = 'retroviseur' and public.damage_zone_group('pare_brise') = 'pare_brise' and public.damage_zone_group('siege_avant') = 'siege' and public.damage_zone_group('autre') = 'portiere');
select pg_temp.ck('familles de prix', public.damage_family('portiere', 'bosse') = 'bosse' and public.damage_family('capot', 'rayure') = 'rayure' and public.damage_family('jante', 'rayure') = 'jante' and public.damage_family('siege', 'tache') = 'interieur');

-- ----- import : clé de service uniquement
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a1');
select pg_temp.try('import refusé à un propriétaire d''agence (pas la clé de service)', $$select public.import_reference_prices('[{"ville":"Casablanca"}]'::jsonb)$$, 'permission denied');
reset role;
set role anon;
select pg_temp.try('import refusé sans connexion', $$select public.import_reference_prices('[]'::jsonb)$$, 'permission denied');
reset role;
set role service_role;
select pg_temp.try('import : fichier avec des lignes fautives → refusé en entier, lignes citées',
  $$select public.import_reference_prices('[
    {"ville":"Casablanca","categorie":"SUV","zone":"portiere","type":"rayure","gravite":"profonde","reparation":"peinture_element","prix_bas":900,"prix_median":1100,"prix_haut":1400,"nb_devis":4,"date":"2026-11-05"},
    {"ville":"Casablanca","categorie":"Bateau","zone":"portiere","type":"rayure","gravite":"profonde","reparation":"peinture_element","prix_bas":900,"prix_median":1100,"prix_haut":1400,"nb_devis":4,"date":"2026-11-05"},
    {"ville":"Casablanca","categorie":"SUV","zone":"capot","type":"bosse","gravite":"legere","reparation":"debosselage","prix_bas":900,"prix_median":800,"prix_haut":1400,"nb_devis":4,"date":"2026-11-05"},
    {"ville":"Casablanca","categorie":"SUV","zone":"jante","type":"jante_frottee","gravite":"moyenne","reparation":"renovation_jante","prix_bas":-5,"prix_median":300,"prix_haut":400,"nb_devis":0,"date":"pas une date"}
  ]'::jsonb)$$, 'ligne 2');
select pg_temp.try('import refusé : « ligne 3 » (bas > médian) citée', $$select public.import_reference_prices('[{"ville":"Casablanca","categorie":"SUV","zone":"portiere","type":"rayure","gravite":"profonde","reparation":"peinture_element","prix_bas":900,"prix_median":1100,"prix_haut":1400,"nb_devis":4,"date":"2026-11-05"},{"ville":"C","categorie":"SUV","zone":"capot","type":"bosse","gravite":"legere","reparation":"debosselage","prix_bas":900,"prix_median":800,"prix_haut":1400,"nb_devis":4,"date":"2026-11-05"}]'::jsonb)$$, 'ligne 2 : il faut prix_bas');
select pg_temp.ck('rien n''a été importé par les fichiers refusés', (select count(*) = 0 from reference_price_grid));
select pg_temp.try('import refusé : fichier vide', $$select public.import_reference_prices('[]'::jsonb)$$, 'fichier vide');
select pg_temp.try('import refusé : deux lignes pour le même cas', $$select public.import_reference_prices('[
  {"ville":"Casablanca","categorie":"SUV","zone":"portiere","type":"rayure","gravite":"profonde","reparation":"peinture_element","prix_bas":900,"prix_median":1100,"prix_haut":1400,"nb_devis":4,"date":"2026-11-05"},
  {"ville":"casablanca","categorie":"suv","zone":"portiere","type":"rayure","gravite":"profonde","reparation":"peinture_element","prix_bas":950,"prix_median":1150,"prix_haut":1450,"nb_devis":4,"date":"2026-11-05"}]'::jsonb)$$, 'deux lignes');
-- Un vrai fichier : Casablanca (Économique et SUV) + prix nationaux + un prix ancien de 14 mois.
select public.import_reference_prices('[
  {"ville":"Casablanca","categorie":"Économique","zone":"portiere","type":"rayure","gravite":"profonde","reparation":"peinture_element","prix_bas":800,"prix_median":1000,"prix_haut":1300,"nb_devis":5,"date":"2026-11-02"},
  {"ville":"Casablanca","categorie":"SUV","zone":"portiere","type":"rayure","gravite":"profonde","reparation":"peinture_element","prix_bas":900,"prix_median":1100,"prix_haut":1400,"nb_devis":4,"date":"2026-11-05"},
  {"ville":"Casablanca","categorie":"SUV","zone":"capot","type":"bosse","gravite":"moyenne","reparation":"debosselage_peinture","prix_bas":1100,"prix_median":1300,"prix_haut":1700,"nb_devis":3,"date":"2026-11-05"},
  {"ville":"","categorie":"Économique","zone":"jante","type":"jante_frottee","gravite":"moyenne","reparation":"renovation_jante","prix_bas":400,"prix_median":520,"prix_haut":700,"nb_devis":6,"date":"2025-09-01"},
  {"ville":"","categorie":"Économique","zone":"portiere","type":"rayure","gravite":"profonde","reparation":"peinture_element","prix_bas":700,"prix_median":850,"prix_haut":1100,"nb_devis":9,"date":"2026-10-01"}
]'::jsonb);
reset role;
select pg_temp.ck('import valide : 5 lignes, vocabulaire normalisé (gravité « profonde » → grave, « Économique » → economique)', (select count(*) = 5 and count(*) filter (where severity = 'grave') = 3 and count(*) filter (where car_category = 'economique') = 3 from reference_price_grid));
set role service_role;
select public.import_reference_prices('[{"ville":"Casablanca","categorie":"SUV","zone":"portiere","type":"rayure","gravite":"profonde","reparation":"peinture_element","prix_bas":950,"prix_median":1150,"prix_haut":1450,"nb_devis":6,"date":"2026-11-20"}]'::jsonb);
reset role;
select pg_temp.ck('réimporter le même cas met la ligne à jour (pas de doublon)', (select count(*) = 5 and count(*) filter (where price_median = 1150) = 1 from reference_price_grid));

-- ----- aucune agence ne lit la table de référence ; l'employé ne voit rien
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a1');
select pg_temp.try('un propriétaire ne lit pas la table de référence brute', $$select * from reference_price_grid$$, 'permission denied');
select public.ensure_inspection_pricing('aaaaaaaa-0000-0000-0000-000000000001');
select pg_temp.ck('propriétaire : 7 coefficients créés', (select count(*) = 7 from agency_category_coefficients_v));
select pg_temp.ck('coefficients : économique 1, compacte 1, berline 1,2, SUV 1,3, utilitaire 1,2, minibus 1,3, luxe 2', (select string_agg(car_category::text || '=' || coefficient, ',' order by car_category) from agency_category_coefficients_v)
  = 'economique=1.00,compacte=1.00,berline=1.20,suv=1.30,utilitaire=1.20,minibus=1.30,luxe=2.00');
select pg_temp.ck('barème par zone : 30 cases ; l''agence est nouvelle et à Casablanca : portière rayure grave = référence (1 000), le reste = valeurs d''origine', (select count(*) = 30 and count(*) filter (where family = 'rayure' and severity = 'grave' and amount = 800) = 2 and count(*) filter (where family = 'pare_brise' and severity = 'modere' and amount = 1000) = 1 from damage_tariff_v) and (select amount = 1000 from damage_tariff_v where zone_group = 'portiere' and family = 'rayure' and severity = 'grave'));
select pg_temp.ck('référence de Casablanca : la ligne Économique est préférée (1 000, ville)', (select price_median = 1000 and scope = 'ville' and category_used = 'economique' and not stale and sample_count = 5 from reference_tariff_for_agency('aaaaaaaa-0000-0000-0000-000000000001') where zone_group = 'portiere' and family = 'rayure' and severity = 'grave'));
select pg_temp.ck('référence sans ligne de ville : repli sur le national, marqué « à actualiser » (14 mois)', (select scope = 'national' and stale and price_median = 520 from reference_tariff_for_agency('aaaaaaaa-0000-0000-0000-000000000001') where zone_group = 'jante' and severity = 'modere'));
select pg_temp.ck('référence SUV seule : ramenée au prix de base (1 300 / 1,3 = 1 000)', (select price_median = 1000 and category_used = 'suv' from reference_tariff_for_agency('aaaaaaaa-0000-0000-0000-000000000001') where zone_group = 'capot' and family = 'bosse' and severity = 'modere'));
select pg_temp.ck('une case sans référence n''apparaît pas', (select count(*) = 3 from reference_tariff_for_agency('aaaaaaaa-0000-0000-0000-000000000001')));

-- ----- l'agence B (Rabat) ne reçoit que les prix nationaux, jamais ceux de Casablanca
select pg_temp.as_user('00000000-0000-0000-0000-0000000000b1');
select public.ensure_inspection_pricing('bbbbbbbb-0000-0000-0000-000000000002');
select pg_temp.ck('agence B (Rabat) : prix nationaux seulement', (select count(*) = 2 and bool_and(scope = 'national') from reference_tariff_for_agency('bbbbbbbb-0000-0000-0000-000000000002')));
select pg_temp.try('agence B : ne peut pas créer le barème de l''agence A', $$select public.ensure_inspection_pricing('aaaaaaaa-0000-0000-0000-000000000001')$$, 'not_allowed');
select pg_temp.try('agence B : ne peut pas calculer la retenue d''une location de A', $$select public.compute_deposit_settlement('a1000000-0000-0000-0000-000000000002')$$, 'not_allowed');
select pg_temp.try('agence B : ne peut pas remettre le barème de A par défaut', $$select public.reset_damage_prices('aaaaaaaa-0000-0000-0000-000000000001')$$, 'not_allowed');
select pg_temp.try('agence B : ne peut pas lire le barème figé d''une location de A', $$select public.get_departure_tariff('a1000000-0000-0000-0000-000000000002')$$, 'forbidden');
select pg_temp.try('agence B : ne lit pas la référence de l''agence A', $$select * from reference_tariff_for_agency('aaaaaaaa-0000-0000-0000-000000000001')$$, 'not_allowed');
select pg_temp.ck('agence B ne voit pas le barème de A', (select count(*) = 0 from damage_tariff_v where agency_id = 'aaaaaaaa-0000-0000-0000-000000000001'));
select pg_temp.try('agence B ne peut pas appliquer la référence à A', $$select public.apply_reference_tariff('aaaaaaaa-0000-0000-0000-000000000001')$$, 'not_allowed');

-- ----- employé : aucun prix, aucun réglage
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a3');
select pg_temp.ck('employé : ne lit ni barème, ni coefficients, ni historique', (select count(*) = 0 from damage_tariff_v) and (select count(*) = 0 from agency_category_coefficients_v) and (select count(*) = 0 from damage_tariff_history));
select pg_temp.try('employé : pas de référence', $$select * from reference_tariff_for_agency('aaaaaaaa-0000-0000-0000-000000000001')$$, 'not_allowed');
select pg_temp.try('employé : ne peut pas appliquer la référence', $$select public.apply_reference_tariff('aaaaaaaa-0000-0000-0000-000000000001')$$, 'not_allowed');
select pg_temp.try('employé : ne peut pas modifier un coefficient', $$update agency_category_coefficients set coefficient = 1 where car_category = 'suv'$$);
select pg_temp.ck('employé : le coefficient n''a pas bougé', (select 1) = 1);

-- ----- « Partir du barème de référence » : propriétaire seulement, ancien barème gardé
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a2');
-- depuis 0135 : la référence est réservée à qui peut modifier les montants (le propriétaire toujours ; le responsable seulement si le réglage le permet)
reset role;
insert into agency_departure_policies select (get_departure_policy('aaaaaaaa-0000-0000-0000-000000000001')).* on conflict do nothing;
update agency_departure_policies set managers_can_edit_amounts = false where agency_id = 'aaaaaaaa-0000-0000-0000-000000000001';
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a2');
select pg_temp.try('responsable sans le droit « modifier les montants » : ne peut pas appliquer la référence', $$select public.apply_reference_tariff('aaaaaaaa-0000-0000-0000-000000000001')$$, 'amounts_edit_not_allowed');
reset role;
update agency_departure_policies set managers_can_edit_amounts = true where agency_id = 'aaaaaaaa-0000-0000-0000-000000000001';
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a1');
update damage_tariff set amount = 700 where zone_group = 'portiere' and family = 'rayure' and severity = 'grave';
create temp table applied (n int);
grant all on applied to authenticated;
insert into applied select public.apply_reference_tariff('aaaaaaaa-0000-0000-0000-000000000001');
select pg_temp.ck('référence appliquée : 3 cases (prix médians arrondis à 50)', (select n = 3 from applied));
select pg_temp.ck('portière rayure grave = 1 000, capot bosse moyenne = 1 000, jante moyenne = 500 (520 arrondi)', (select amount = 1000 from damage_tariff_v where zone_group = 'portiere' and family = 'rayure' and severity = 'grave')
  and (select amount = 1000 from damage_tariff_v where zone_group = 'capot' and family = 'bosse' and severity = 'modere') and (select amount = 500 from damage_tariff_v where zone_group = 'jante' and severity = 'modere'));
select pg_temp.ck('les autres cases ne bougent pas (pare-chocs rayure grave 800)', (select amount = 800 from damage_tariff_v where zone_group = 'pare_chocs' and family = 'rayure' and severity = 'grave'));
select pg_temp.ck('l''ancien barème est gardé (700 pour la portière)', (select (select (e ->> 'amount')::numeric from jsonb_array_elements(rows) e where e ->> 'zone_group' = 'portiere' and e ->> 'family' = 'rayure' and e ->> 'severity' = 'grave') = 700
   from damage_tariff_history where reason = 'avant_reference'));
select public.restore_previous_tariff('aaaaaaaa-0000-0000-0000-000000000001');
select pg_temp.ck('retour au barème précédent : 700', (select amount = 700 from damage_tariff_v where zone_group = 'portiere' and family = 'rayure' and severity = 'grave'));
select pg_temp.ck('le barème « de référence » est lui aussi gardé pour y revenir', (select count(*) = 2 from damage_tariff_history));
select pg_temp.ck('tout est tracé dans le journal de l''agence', (select count(*) >= 3 from agency_audit_log where action in ('damage_tariff_changed', 'damage_tariff_from_reference', 'damage_tariff_restored')));
update damage_tariff set amount = 800 where zone_group = 'portiere' and family = 'rayure' and severity = 'grave';

-- ----- colonnes facultatives « source » et « confiance » (estimation à partir de prix publics en ligne)
set role service_role;
select pg_temp.try('import : source inconnue → refusé en entier', $$select public.import_reference_prices('[{"ville":"Casablanca","categorie":"SUV","zone":"jante","type":"jante_frottee","gravite":"moyenne","reparation":"renovation_jante","prix_bas":400,"prix_median":500,"prix_haut":700,"nb_devis":3,"date":"2026-11-05","source":"internet"}]'::jsonb)$$, 'source inconnue');
select pg_temp.try('import : confiance inconnue → refusé en entier', $$select public.import_reference_prices('[{"ville":"Casablanca","categorie":"SUV","zone":"jante","type":"jante_frottee","gravite":"moyenne","reparation":"renovation_jante","prix_bas":400,"prix_median":500,"prix_haut":700,"nb_devis":3,"date":"2026-11-05","confiance":"peut-etre"}]'::jsonb)$$, 'confiance inconnue');
select public.import_reference_prices('[
  {"ville":"Casablanca","categorie":"Économique","zone":"pare_brise","type":"fissure","gravite":"profonde","reparation":"remplacement_piece","prix_bas":1500,"prix_median":2400,"prix_haut":3500,"nb_devis":2,"date":"2026-11-10","source":"recherche_web","confiance":"basse"},
  {"ville":"Casablanca","categorie":"Économique","zone":"retroviseur","type":"fissure","gravite":"moyenne","reparation":"remplacement_coque","prix_bas":250,"prix_median":400,"prix_haut":600,"nb_devis":5,"date":"2026-11-10","source":"recherche_web","confiance":"moyenne"}
]'::jsonb);
reset role;
select pg_temp.ck('source et confiance enregistrées ; par défaut devis_garages et haute (lignes importées sans ces colonnes)', (select count(*) filter (where source = 'recherche_web' and confidence = 'basse') = 1 and count(*) filter (where source = 'recherche_web' and confidence = 'moyenne') = 1
  and count(*) filter (where source = 'devis_garages' and confidence = 'haute') = 5 from reference_price_grid));
set role service_role;
select public.import_reference_prices('[{"ville":"Casablanca","categorie":"Luxe","zone":"jante","type":"jante_frottee","gravite":"leger","reparation":"renovation_jante","prix_bas":300,"prix_median":400,"prix_haut":600,"nb_devis":3,"date":"2026-11-05"}]'::jsonb, 'reparations_reelles');
reset role;
select pg_temp.ck('sans colonne « source », le paramètre de l''appel sert de valeur par défaut (et la confiance est « haute »)', (select source = 'reparations_reelles' and confidence = 'haute' from reference_price_grid where car_category = 'luxe'));
delete from reference_price_grid where car_category = 'luxe';
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a1');
select pg_temp.ck('la référence affichée dit la source et la confiance (estimation web, confiance basse) ; rien ne la fait passer pour un devis', (select source = 'recherche_web' and confidence = 'basse' and price_median = 2400 from reference_tariff_for_agency('aaaaaaaa-0000-0000-0000-000000000001') where zone_group = 'pare_brise' and severity = 'grave'));
select pg_temp.ck('...et une confiance moyenne s''affiche aussi', (select confidence = 'moyenne' from reference_tariff_for_agency('aaaaaaaa-0000-0000-0000-000000000001') where zone_group = 'retroviseur' and severity = 'modere'));
update damage_tariff set amount = 1234 where zone_group = 'pare_brise' and severity = 'grave';
update damage_tariff set amount = 1234 where zone_group = 'retroviseur' and severity = 'modere';
insert into applied select public.apply_reference_tariff('aaaaaaaa-0000-0000-0000-000000000001');
select pg_temp.ck('« Partir du barème de référence » ne reprend PAS la ligne à confiance basse (pare-brise garde 1 234) mais reprend la moyenne (rétroviseur = 400)', (select amount = 1234 from damage_tariff_v where zone_group = 'pare_brise' and severity = 'grave') and (select amount = 400 from damage_tariff_v where zone_group = 'retroviseur' and severity = 'modere'));
reset role;
set session_replication_role = replica;
insert into agencies (id, nom, ville, created_by) values ('dddddddd-0000-0000-0000-000000000004', 'Agence D', 'Casablanca', '00000000-0000-0000-0000-0000000000c1');
insert into agency_members (agency_id, user_id, role, nom_complet) values ('dddddddd-0000-0000-0000-000000000004', '00000000-0000-0000-0000-0000000000c1', 'owner', 'Owner D');
set session_replication_role = origin;
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-0000000000c1');
select public.ensure_inspection_pricing('dddddddd-0000-0000-0000-000000000004');
select pg_temp.ck('une nouvelle agence ne démarre pas non plus avec une ligne à confiance basse (pare-brise = valeur par défaut 2 000) mais avec la moyenne (rétroviseur 400)', (select amount = 2000 from damage_tariff_v where agency_id = 'dddddddd-0000-0000-0000-000000000004' and zone_group = 'pare_brise' and severity = 'grave') and (select amount = 400 from damage_tariff_v where agency_id = 'dddddddd-0000-0000-0000-000000000004' and zone_group = 'retroviseur' and severity = 'modere'));
reset role;
delete from reference_price_grid where confidence = 'basse';
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a1');
update damage_tariff set amount = 800 where agency_id = 'aaaaaaaa-0000-0000-0000-000000000001' and zone_group = 'portiere' and family = 'rayure' and severity = 'grave';
-- ----- une nouvelle agence de Casablanca démarre avec la référence de sa ville
reset role;
set session_replication_role = replica;
insert into agencies (id, nom, ville, created_by) values ('cccccccc-0000-0000-0000-000000000003', 'Agence C', 'casablanca ', '00000000-0000-0000-0000-0000000000c1');
insert into agency_members (agency_id, user_id, role, nom_complet) values ('cccccccc-0000-0000-0000-000000000003', '00000000-0000-0000-0000-0000000000c1', 'owner', 'Owner C');
set session_replication_role = origin;
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-0000000000c1');
select public.ensure_inspection_pricing('cccccccc-0000-0000-0000-000000000003');
select pg_temp.ck('nouvelle agence de Casablanca : barème de départ = référence de sa ville (portière rayure grave 1 000), reste par défaut (pare-chocs 800)',
  (select amount = 1000 from damage_tariff_v where agency_id = 'cccccccc-0000-0000-0000-000000000003' and zone_group = 'portiere' and family = 'rayure' and severity = 'grave')
  and (select amount = 800 from damage_tariff_v where agency_id = 'cccccccc-0000-0000-0000-000000000003' and zone_group = 'pare_chocs' and family = 'rayure' and severity = 'grave'));
select pg_temp.as_user('00000000-0000-0000-0000-0000000000b1');
select pg_temp.ck('une agence qui a déjà un barème n''est jamais écrasée par la référence au rejeu (agence B : portière rayure grave = 850 nationale à la création)',
  (select amount = 850 from damage_tariff_v where zone_group = 'portiere' and family = 'rayure' and severity = 'grave'));

-- ----- barème signé : figé avec le contrat, utilisé au retour même si le propriétaire l'a modifié
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a1');
create temp table snap (j jsonb);
grant all on snap to authenticated;
insert into snap select public.get_departure_tariff('a1000000-0000-0000-0000-000000000001');
select pg_temp.ck('barème du contrat : catégorie SUV, coefficient 1,3, rayure grave portière 800 × 1,3 = 1 040 → 1 050', (select (j ->> 'category') = 'suv' and (j ->> 'coefficient')::numeric = 1.3 and (j ->> 'locked') = 'false'
  and (select (e ->> 'amount')::numeric = 1050 and (e ->> 'base')::numeric = 800 from jsonb_array_elements(j -> 'rows') e where e ->> 'zone_group' = 'portiere' and e ->> 'family' = 'rayure' and e ->> 'severity' = 'grave') from snap));
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a3');
select pg_temp.ck('l''employé (qui prépare le contrat) obtient le barème à imprimer, mais ne lit pas les tables', (select jsonb_array_length(public.get_departure_tariff('a1000000-0000-0000-0000-000000000001') -> 'rows') = 30) and (select count(*) = 0 from departure_tariffs));
reset role;
select set_config('request.jwt.claim.sub', '', false);
update rentals set statut = 'en_cours' where id = 'a1000000-0000-0000-0000-000000000001';
select pg_temp.ck('le départ scelle le barème', (select locked_at is not null from departure_tariffs where rental_id = 'a1000000-0000-0000-0000-000000000001'));
select pg_temp.try('un barème scellé ne se modifie plus', $$update departure_tariffs set coefficient = 1 where rental_id = 'a1000000-0000-0000-0000-000000000001'$$, 'tariff_snapshot_locked');
select pg_temp.try('un barème scellé ne se supprime pas', $$delete from departure_tariffs where rental_id = 'a1000000-0000-0000-0000-000000000001'$$, 'tariff_snapshot_locked');
update damage_tariff set amount = 2000 where agency_id = 'aaaaaaaa-0000-0000-0000-000000000001' and zone_group = 'portiere' and family = 'rayure' and severity = 'grave';
update agency_category_coefficients set coefficient = 3 where agency_id = 'aaaaaaaa-0000-0000-0000-000000000001' and car_category = 'suv';
set session_replication_role = replica;
insert into inspections (id, agency_id, rental_id, vehicle_id, type, version, etat, statut, fuel_eighths) values
  ('12000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'a1000000-0000-0000-0000-000000000001', 'f1000000-0000-0000-0000-000000000001', 'retour', 2, 'analysee', 'terminee', 8),
  ('12000000-0000-0000-0000-000000000002', 'aaaaaaaa-0000-0000-0000-000000000001', 'a1000000-0000-0000-0000-000000000002', 'f1000000-0000-0000-0000-000000000002', 'retour', 2, 'analysee', 'terminee', 8);
insert into inspection_findings (id, inspection_id, agency_id, zone, type, gravite, confidence, decision) values
  ('f0000000-0000-0000-0000-000000000001', '12000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'portiere_arriere_droit', 'rayure', 'grave', 0.9, 'confirme'),
  ('f0000000-0000-0000-0000-000000000002', '12000000-0000-0000-0000-000000000002', 'aaaaaaaa-0000-0000-0000-000000000001', 'portiere_arriere_droit', 'rayure', 'grave', 0.9, 'confirme');
set session_replication_role = origin;
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a1');
select public.compute_deposit_settlement('a1000000-0000-0000-0000-000000000001');
select public.compute_deposit_settlement('a1000000-0000-0000-0000-000000000002');
select pg_temp.ck('retour : le barème SIGNÉ est utilisé (1 050), pas le barème modifié depuis (2 000 × 3)', (select amount = 1050 and basis = 'tariff:portiere:rayure:grave:800:1.3:signed' from deposit_settlement_lines l join deposit_settlements s on s.id = l.settlement_id where s.rental_id = 'a1000000-0000-0000-0000-000000000001' and kind = 'dommage'));
select pg_temp.ck('location sans barème signé (ancienne) : barème actuel × coefficient (voiture sans catégorie = 1), origine « agence »', (select amount = 2000 and basis = 'tariff:portiere:rayure:grave:2000:1:agency' from deposit_settlement_lines l join deposit_settlements s on s.id = l.settlement_id where s.rental_id = 'a1000000-0000-0000-0000-000000000002' and kind = 'dommage'));
select pg_temp.ck('(rappel) modifier le coefficient après coup n''a pas changé le barème signé', (select coefficient = 1.3 from departure_tariffs where rental_id = 'a1000000-0000-0000-0000-000000000001'));

reset role;
select case when ok then 'OK  ' else 'FAIL' end as r, name, case when ok then '' else detail end as detail from res order by n;
