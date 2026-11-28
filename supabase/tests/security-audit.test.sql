-- Audit de sécurité piloté par le catalogue : CHAQUE fonction du schéma public appelable par un utilisateur connecté (ou anonyme) est essayée par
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

-- ----- identifiants réels de l'agence A (toutes les tables qui ont agency_id) : ce que l'étranger va essayer de viser
create temp table pool (id uuid, source text);
grant all on pool to authenticated, anon;
do $$
declare t record;
begin
  insert into pool values ('aaaaaaaa-0000-0000-0000-000000000001', 'agencies');
  for t in select c.table_name from information_schema.columns c join information_schema.columns i on i.table_schema = c.table_schema and i.table_name = c.table_name and i.column_name = 'id' and i.data_type = 'uuid'
            where c.table_schema = 'public' and c.column_name = 'agency_id' and c.table_name in (select table_name from information_schema.tables where table_schema = 'public' and table_type = 'BASE TABLE') loop
    execute format('insert into pool select id, %L from public.%I where agency_id = %L limit 3', t.table_name, t.table_name, 'aaaaaaaa-0000-0000-0000-000000000001');
  end loop;
  insert into pool values ('00000000-0000-0000-0000-0000000000a1', 'users'), ('00000000-0000-0000-0000-0000000000a3', 'users');
end $$;
select pg_temp.ck('l''audit dispose d''identifiants réels (agence, locations, voitures, clients, contrats, inspections, retenue…)', (select count(distinct source) >= 12 from pool), (select string_agg(distinct source, ',') from pool));

-- ----- 1. fonctions d'aide aux droits : jamais NULL, pour un membre, un étranger, un utilisateur sans agence et un inconnu
create temp table helper_results (fn text, who text, result text);
grant all on helper_results to authenticated, anon;
do $$
declare
  f record; who record; arg text; v text; n int;
begin
  for f in select p.oid, p.proname, p.pronargs, p.proargtypes::oid[] as types from pg_proc p where p.pronamespace = 'public'::regnamespace and p.prorettype = 'boolean'::regtype and p.prokind = 'f'
            and (p.proname ~ '^(is_|can_|has_|agency_has|vehicle_open|chat_is)' ) loop
    for who in select * from (values ('00000000-0000-0000-0000-0000000000a1', 'membre'), ('00000000-0000-0000-0000-0000000000b1', 'autre agence'), ('00000000-0000-0000-0000-0000000000e1', 'sans agence'), ('', 'inconnu')) w(uid, name) loop
      for n in 1..2 loop
        perform set_config('request.jwt.claim.sub', who.uid, true);
        perform set_config('role', 'authenticated', true);
        begin
          execute format('select (%I(%s))::text', f.proname, (select coalesce(string_agg(case format_type(t, null) when 'uuid' then format('%L::uuid', case when n = 1 then 'aaaaaaaa-0000-0000-0000-000000000001' else '99999999-0000-0000-0000-000000000009' end)
              when 'text' then '''storage''' else format('null::%s', format_type(t, null)) end, ', '), '') from unnest(f.types) t)) into v;
          insert into helper_results values (f.proname, who.name || case n when 1 then '/A' else '/inconnu' end, coalesce(v, 'NULL'));
        exception when others then insert into helper_results values (f.proname, who.name, 'erreur : ' || sqlerrm);
        end;
        perform set_config('role', 'none', true);
      end loop;
    end loop;
  end loop;
end $$;
select pg_temp.ck('fonctions d''aide aux droits : jamais NULL (true ou false), pour chaque type d''utilisateur', (select count(*) = 0 from helper_results where result = 'NULL'), (select string_agg(fn || ' (' || who || ')', ', ') from helper_results where result = 'NULL'));
select pg_temp.ck('aide aux droits : le membre est reconnu, l''étranger et l''utilisateur sans agence sont refusés (is_agency_member / is_agency_manager)',
  (select bool_and((who = 'membre/A') = (result = 'true')) from helper_results where fn in ('is_agency_member', 'is_agency_manager')));
select pg_temp.ck('aide aux droits : plusieurs fonctions contrôlées', (select count(distinct fn) >= 8 from helper_results), (select string_agg(distinct fn, ',') from helper_results));

-- ----- 2. CHAQUE fonction appelable : un étranger et un utilisateur sans agence sont refusés ; le membre, lui, y arrive (sinon le test ne prouverait rien)
create temp table audit (fn text, insider boolean, leak_other text, leak_loner text, leak_anon text);
grant all on audit to authenticated, anon;
create function pg_temp.audit_call(p_oid oid, p_candidate uuid, p_uid text, p_role text, p_mode int default 0) returns text language plpgsql as $$
declare
  f record; v_sql text; v_before bigint; v_after bigint; v_out text := ''; v_args text;
begin
  select p.proname, p.pronargs, p.proargtypes::oid[] as types, coalesce(p.proargnames, '{}') as names, p.proretset, p.prorettype::regtype::text as ret into f from pg_proc p where p.oid = p_oid;
  select coalesce(string_agg(case format_type(t.type, null)
      when 'uuid' then format('%L::uuid', case when p_mode = 1 and t.ord = 1 then 'aaaaaaaa-0000-0000-0000-000000000001'::uuid else p_candidate end)
      when 'text' then format('%L', case t.name when 'p_type' then 'depart' when 'p_key' then 'gps' when 'p_kind' then 'assurance' when 'p_email' then 'x@x.test' when 'p_reason' then 'raison de test' when 'p_zone' then 'capot'
                                       when 'p_gravite' then 'grave' when 'p_bucket' then 'inspections' else 'x' end)
      when 'integer' then '1' when 'bigint' then '1' when 'smallint' then '1' when 'numeric' then '1' when 'boolean' then 'false' when 'timestamp with time zone' then 'now()' when 'date' then 'current_date'
      when 'jsonb' then '''{}''::jsonb' else format('null::%s', format_type(t.type, null)) end, ', ' order by t.ord), '')
    into v_args from (select u.type, u.ord, f.names[u.ord::int] as name from unnest(f.types) with ordinality as u(type, ord)) t;
  if f.ret = 'void' then v_sql := format('select public.%I(%s)', f.proname, v_args);
  elsif f.proretset or f.ret = 'record' then v_sql := format('select coalesce(jsonb_agg(to_jsonb(t)), ''[]''::jsonb)::text from public.%I(%s) t', f.proname, v_args);
  else v_sql := format('select coalesce(public.%I(%s)::text, '''')', f.proname, v_args); end if;
  select coalesce(sum(n_tup_ins + n_tup_upd + n_tup_del), 0) into v_before from pg_stat_xact_user_tables;
  perform set_config('request.jwt.claim.sub', p_uid, true);
  perform set_config('role', p_role, true);
  begin
    if f.ret = 'void' then execute v_sql; else execute v_sql into v_out; end if;
  exception when others then
    perform set_config('role', 'none', true);
    return 'ERR';
  end;
  perform set_config('role', 'none', true);
  select coalesce(sum(n_tup_ins + n_tup_upd + n_tup_del), 0) into v_after from pg_stat_xact_user_tables;
  -- Le résultat est comparé à celui obtenu avec un identifiant qui n'existe pas : seule une DIFFÉRENCE trahit une donnée de l'agence A.
  return format('OK|%s|%s', v_after - v_before, replace(replace(coalesce(v_out, ''), p_candidate::text, '<ID>'), 'aaaaaaaa-0000-0000-0000-000000000001', '<ID>'));
end $$;
-- Chaque essai est annulé (aucun effet durable) : on lit le résultat puis on force l'annulation.
create function pg_temp.audit_try(p_oid oid, p_candidate uuid, p_uid text, p_role text, p_mode int default 0) returns text language plpgsql as $$
declare r text;
begin
  begin
    r := pg_temp.audit_call(p_oid, p_candidate, p_uid, p_role, p_mode);
    raise exception 'annulation' using errcode = 'P0001', detail = r;
  exception when others then
    if sqlerrm = 'annulation' then get stacked diagnostics r = pg_exception_detail; else r := 'ERR'; end if;
  end;
  return r;
end $$;
do $$
declare
  f record; c record; r text; v_base text; v_insider boolean; v_other text; v_loner text; v_anon text;
  v_nil constant uuid := '99999999-0000-0000-0000-000000000009';
  u record;
begin
  for f in select p.oid, p.proname from pg_proc p
            where p.pronamespace = 'public'::regnamespace and p.prokind = 'f' and p.prorettype <> 'trigger'::regtype and p.proname not like 'audit\_%' and p.provolatile <> 'i'
              and (has_function_privilege('authenticated', p.oid, 'execute') or has_function_privilege('anon', p.oid, 'execute')) order by p.proname loop
    v_insider := false; v_other := null; v_loner := null; v_anon := null;
    for c in select distinct id, m from pool, (values (0), (1)) modes(m) loop
      if not v_insider then
        r := pg_temp.audit_try(f.oid, c.id, '00000000-0000-0000-0000-0000000000a1', 'authenticated', c.m);
        if r <> 'ERR' then v_insider := true; end if;
      end if;
      for u in select * from (values ('00000000-0000-0000-0000-0000000000b1', 'authenticated', 'o'), ('00000000-0000-0000-0000-0000000000e1', 'authenticated', 'l'), ('', 'anon', 'a')) x(uid, rol, who) loop
        continue when u.who = 'a' and not has_function_privilege('anon', f.oid, 'execute');
        r := pg_temp.audit_try(f.oid, c.id, u.uid, u.rol, c.m);
        if r <> 'ERR' then
          v_base := pg_temp.audit_try(f.oid, v_nil, u.uid, u.rol, c.m);
          -- fuite : une écriture, ou un résultat qui diffère de celui d'un identifiant inexistant (l'agence A se distingue du vide)
          if split_part(r, '|', 2) <> '0' or r is distinct from v_base then
            if u.who = 'o' then v_other := coalesce(v_other || ' ; ', '') || left(r, 60);
            elsif u.who = 'l' then v_loner := coalesce(v_loner || ' ; ', '') || left(r, 60);
            else v_anon := coalesce(v_anon || ' ; ', '') || left(r, 60); end if;
          end if;
        end if;
      end loop;
    end loop;
    insert into audit values (f.proname, v_insider, left(v_other, 300), left(v_loner, 300), left(v_anon, 300));
  end loop;
end $$;
select pg_temp.ck('audit : toutes les fonctions appelables ont été essayées', (select count(*) >= 90 from audit), (select count(*)::text from audit));
select pg_temp.ck('audit : aucune fonction ne renvoie de données ni n''écrit pour un utilisateur d''une AUTRE agence', (select count(*) = 0 from audit where leak_other is not null), (select string_agg(fn || ' → ' || left(leak_other, 70), E' ; ') from audit where leak_other is not null));
select pg_temp.ck('audit : aucune fonction ne renvoie de données ni n''écrit pour un utilisateur SANS agence', (select count(*) = 0 from audit where leak_loner is not null), (select string_agg(fn || ' → ' || left(leak_loner, 70), E' ; ') from audit where leak_loner is not null));
select pg_temp.ck('audit : aucune fonction ne renvoie de données ni n''écrit pour un visiteur anonyme', (select count(*) = 0 from audit where leak_anon is not null), (select string_agg(fn || ' → ' || left(leak_anon, 70), E' ; ') from audit where leak_anon is not null));
select pg_temp.ck('audit : les fonctions que le membre n''a pas pu exécuter avec les identifiants de test (à vérifier à la main)', true, (select string_agg(fn, ', ' order by fn) from audit where not insider));


-- ----- 3. fonctions qui demandent des arguments précis (l'essai générique ne pouvait pas les exécuter) : refus explicite pour l'étranger, le compte sans agence et l'anonyme
create temp table risky (name text, stmt text, admin_only boolean default false);
grant all on risky to authenticated, anon;
reset role;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a1', false);
set role authenticated;
create temp table inv (id uuid);
grant all on inv to authenticated, anon;
insert into inv select (public.create_agency_invite('aaaaaaaa-0000-0000-0000-000000000001', 'nouveau@x.test', 'Jean', 'Dupont', 'employee', null) ->> 'id')::uuid;
reset role;
insert into risky (name, stmt, admin_only) values
  ('add_agency_equipment', $$select public.add_agency_equipment('aaaaaaaa-0000-0000-0000-000000000001', 'Porte-vélo test', 100)$$, false),
  ('add_manual_finding', $$select public.add_manual_finding('12000000-0000-0000-0000-000000000002', 'capot', 'rayure', 'leger')$$, false),
  ('apply_reference_tariff', $$select public.apply_reference_tariff('aaaaaaaa-0000-0000-0000-000000000001')$$, false),
  ('restore_previous_tariff', $$select public.restore_previous_tariff('aaaaaaaa-0000-0000-0000-000000000001')$$, false),
  ('attach_closeup', $$select public.attach_closeup('f0000000-0000-0000-0000-000000000001', '99999999-0000-0000-0000-000000000001')$$, false),
  ('complete_rental_with_contract', $$select public.complete_rental_with_contract('a1000000-0000-0000-0000-000000000002', 'cc000000-0000-0000-0000-000000000001', 100, 50, 'bon', '[]'::jsonb, null, 0, 0, 0, null, null)$$, false),
  ('confirm_rental_departure_check', $$select public.confirm_rental_departure_check('a1000000-0000-0000-0000-000000000001')$$, false),
  ('create_agency_invite', $$select public.create_agency_invite('aaaaaaaa-0000-0000-0000-000000000001', 'autre@x.test', 'Marie', 'Martin', 'employee', null)$$, false),
  ('create_rental_with_accessories', $$select public.create_rental_with_accessories('aaaaaaaa-0000-0000-0000-000000000001', jsonb_build_object('vehicle_id', 'f1000000-0000-0000-0000-000000000001', 'customer_id', 'c1000000-0000-0000-0000-000000000001', 'statut', 'confirmee', 'date_debut_prevue', now() + interval '60 days', 'date_fin_prevue', now() + interval '62 days'), '[]'::jsonb)$$, false),
  ('plan_maintenance', $$select public.plan_maintenance('11000000-0000-0000-0000-000000000001', now() + interval '3 days', 60, 'Garage', false)$$, false),
  ('resend_agency_invite', $$select public.resend_agency_invite((select id from inv))$$, false),
  ('revoke_agency_invite', $$select public.revoke_agency_invite((select id from inv))$$, false),
  ('set_rental_accessories', $$select public.set_rental_accessories('a1000000-0000-0000-0000-000000000001', '[]'::jsonb)$$, false),
  ('set_rental_drivers', $$select public.set_rental_drivers('a1000000-0000-0000-0000-000000000001', null, '{}'::uuid[])$$, false),
  ('set_settlement_report', $$select public.set_settlement_report((select id from deposit_settlements limit 1), 'a/b.pdf')$$, false),
  ('sign_inspection', $$select public.sign_inspection('12000000-0000-0000-0000-000000000002', 'a/sig.png', repeat('a', 64))$$, false),
  ('sign_settlement', $$select public.sign_settlement((select id from deposit_settlements limit 1), 'a/sig.png', repeat('a', 64))$$, false),
  ('skip_inspection', $$select public.skip_inspection('a1000000-0000-0000-0000-000000000002', 'retour', 'autre', 'test')$$, false),
  ('start_rental_with_contract', $$select public.start_rental_with_contract('a1000000-0000-0000-0000-000000000001', 'cc000000-0000-0000-0000-000000000001', 100, 50, 'bon', '[]'::jsonb, null)$$, false),
  ('validate_inspection_state', $$select public.validate_inspection_state('12000000-0000-0000-0000-000000000002')$$, false),
  ('admin_clear_ocr_key', $$select public.admin_clear_ocr_key('aaaaaaaa-0000-0000-0000-000000000001')$$, true),
  ('admin_create_agency', $$select public.admin_create_agency('Pirate', 'Fès', 'pirate@x.test', 'Pi', 'Rate', 30)$$, true),
  ('admin_list_agencies', $$select public.admin_list_agencies()$$, true),
  ('admin_ocr_overview', $$select public.admin_ocr_overview(null, null)$$, true),
  ('admin_reissue_owner_code', $$select public.admin_reissue_owner_code('aaaaaaaa-0000-0000-0000-000000000001', 'owner@x.test')$$, true),
  ('admin_set_agency_access', $$select public.admin_set_agency_access('aaaaaaaa-0000-0000-0000-000000000001', 3650, false, false)$$, true),
  ('admin_set_ocr_key', $$select public.admin_set_ocr_key('aaaaaaaa-0000-0000-0000-000000000001', 'AQ.fake-key-0123456789abcdef', 'free')$$, true),
  ('admin_set_ocr_key_tier', $$select public.admin_set_ocr_key_tier('aaaaaaaa-0000-0000-0000-000000000001', 'paid')$$, true),
  ('admin_set_ocr_pricing', $$select public.admin_set_ocr_pricing(1, 1, 10)$$, true),
  ('settlement_line_action', $$select public.settlement_line_action((select id from deposit_settlement_lines limit 1), 'remove', null, 'geste_commercial', null)$$, false),
  ('set_employees_can_validate_retenue', $$select public.set_employees_can_validate_retenue('aaaaaaaa-0000-0000-0000-000000000001', true)$$, false),
  ('redeem_invite', $$select public.redeem_invite('CODE-INEXISTANT')$$, false);
create temp table risky_out (name text, who text, verdict text, msg text);
grant all on risky_out to authenticated, anon;
create function pg_temp.risky_try(p_stmt text, p_uid text, p_role text) returns text language plpgsql as $$
declare r text;
begin
  begin
    perform set_config('request.jwt.claim.sub', p_uid, true);
    perform set_config('role', p_role, true);
    begin
      execute p_stmt;
      r := 'EXECUTE';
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
declare
  q record; w record; r text;
begin
  for q in select * from risky loop
    -- le membre légitime (propriétaire de A) ne doit pas être refusé POUR DES RAISONS DE DROITS : l'essai est donc valable (sauf les fonctions réservées à l'administrateur de la plateforme)
    if not q.admin_only then
      r := pg_temp.risky_try(q.stmt, '00000000-0000-0000-0000-0000000000a1', 'authenticated');
      insert into risky_out values (q.name, 'propriétaire de A', case when r ~ '^ERR:(not_allowed|forbidden|not_authenticated)|permission denied' then 'REFUSÉ À TORT' else 'ok' end, left(r, 100));
    end if;
    for w in select * from (values ('autre agence', '00000000-0000-0000-0000-0000000000b1', 'authenticated'), ('sans agence', '00000000-0000-0000-0000-0000000000e1', 'authenticated'), ('anonyme', '', 'anon'),
                                  ('employé de A', '00000000-0000-0000-0000-0000000000a3', 'authenticated')) x(who, uid, rol) loop
      continue when w.who = 'employé de A' and not q.admin_only;     -- (l'employé : voir les tests de rôles de chaque fonction)
      r := pg_temp.risky_try(q.stmt, w.uid, w.rol);
      insert into risky_out values (q.name, w.who, case when r = 'EXECUTE' then 'EXÉCUTÉ' else 'refusé' end, left(r, 100));
    end loop;
  end loop;
end $$;
select pg_temp.ck('fonctions à arguments précis : les 32 sont vérifiées', (select count(distinct name) = 32 from risky_out), (select count(distinct name)::text from risky_out));
select pg_temp.ck('fonctions à arguments précis : le propriétaire de A n''est pas refusé pour une raison de droits (l''essai est valable)', (select count(*) = 0 from risky_out where verdict = 'REFUSÉ À TORT'), (select string_agg(name || ' : ' || msg, ' ; ') from risky_out where verdict = 'REFUSÉ À TORT'));
select pg_temp.ck('fonctions à arguments précis : refusées à un utilisateur d''une autre agence', (select count(*) = 0 from risky_out where who = 'autre agence' and verdict = 'EXÉCUTÉ'), (select string_agg(name, ', ') from risky_out where who = 'autre agence' and verdict = 'EXÉCUTÉ'));
select pg_temp.ck('fonctions à arguments précis : refusées à un utilisateur sans agence', (select count(*) = 0 from risky_out where who = 'sans agence' and verdict = 'EXÉCUTÉ'), (select string_agg(name, ', ') from risky_out where who = 'sans agence' and verdict = 'EXÉCUTÉ'));
select pg_temp.ck('fonctions à arguments précis : refusées à un visiteur anonyme', (select count(*) = 0 from risky_out where who = 'anonyme' and verdict = 'EXÉCUTÉ'), (select string_agg(name, ', ') from risky_out where who = 'anonyme' and verdict = 'EXÉCUTÉ'));
select pg_temp.ck('fonctions d''administration de la plateforme : refusées aussi au propriétaire et à l''employé d''une agence', (select count(*) = 0 from risky_out r join risky k on k.name = r.name and k.admin_only where r.verdict = 'EXÉCUTÉ'));
select pg_temp.ck('le refus est bien un refus de DROITS (pas une erreur d''argument) pour l''autre agence', (select count(*) = 0 from risky_out r join risky k on k.name = r.name where r.who = 'autre agence' and not k.admin_only and r.msg !~ 'not_allowed|forbidden|permission denied|row-level security|not_authenticated|not_found|invalid|access_expired|rental_not|inspection_not|settlement_not|finding_not|contract_not|vehicle_not|maintenance_not|invite_not|customer_not'),
  (select string_agg(r.name || ' : ' || r.msg, ' ; ') from risky_out r join risky k on k.name = r.name where r.who = 'autre agence' and not k.admin_only and r.msg !~ 'not_allowed|forbidden|permission denied|row-level security|not_authenticated|not_found|invalid|access_expired|rental_not|inspection_not|settlement_not|finding_not|contract_not|vehicle_not|maintenance_not|invite_not|customer_not'));
-- ----- aucune fonction (hors petites fonctions d'aide aux droits) n'est exécutable par un visiteur anonyme
select pg_temp.ck('aucune fonction de réglage, de calcul ou de signature n''est exécutable par un visiteur anonyme', (select count(*) = 0 from pg_proc p where p.pronamespace = 'public'::regnamespace and p.prokind = 'f' and p.proname !~ '^(is_|can_)' and has_function_privilege('anon', p.oid, 'execute')),
  (select string_agg(p.proname, ', ') from pg_proc p where p.pronamespace = 'public'::regnamespace and p.prokind = 'f' and p.proname !~ '^(is_|can_)' and has_function_privilege('anon', p.oid, 'execute')));

reset role;
select case when ok then 'OK  ' else 'FAIL' end as r, name, case when ok then '' else detail end as detail from res order by n;
