-- Règles d'accès des TABLES, pilotées par le catalogue : pour CHAQUE table du schéma public, un utilisateur d'une AUTRE agence, un compte SANS agence et un ANONYME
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


-- En production, le rôle anonyme a des droits de table par défaut : on les donne ici aussi, pour que ce soient bien les RÈGLES D'ACCÈS qui bloquent.
grant select, insert, update, delete on all tables in schema public to anon, authenticated;
grant usage on schema public to anon;


-- ----- garnir AUTOMATIQUEMENT les tables encore vides (une ligne de l'agence A : les clés étrangères pointent vers des lignes existantes de A)
create function pg_temp.auto_seed(p_tbl text) returns boolean language plpgsql as $$
declare
  c record; v_cols text := ''; v_vals text := ''; v_val text; v_ref record; v_n bigint;
begin
  execute format('select count(*) from public.%I', p_tbl) into v_n;
  if v_n > 0 then return true; end if;
  for c in select a.attname, a.attnum, format_type(a.atttypid, a.atttypmod) as typ, a.atttypid, t.typtype, a.attnotnull, a.atthasdef
             from pg_attribute a join pg_type t on t.oid = a.atttypid
            where a.attrelid = ('public.' || quote_ident(p_tbl))::regclass and a.attnum > 0 and not a.attisdropped and a.attgenerated = '' and a.attidentity = '' order by a.attnum loop
    continue when not (c.attnotnull and not c.atthasdef) and c.attname <> 'agency_id';
    v_val := null;
    if c.attname = 'agency_id' then v_val := quote_literal('aaaaaaaa-0000-0000-0000-000000000001');
    else
      select (select relname from pg_class where oid = k.confrelid) as reftbl, (select attname from pg_attribute where attrelid = k.confrelid and attnum = k.confkey[1]) as refcol, k.confrelid::regclass::text as refname into v_ref
        from pg_constraint k where k.conrelid = ('public.' || quote_ident(p_tbl))::regclass and k.contype = 'f' and k.conkey[1] = c.attnum and array_length(k.conkey, 1) = 1;
      if v_ref.refname is not null then
        if v_ref.refname like '%users' then v_val := quote_literal('00000000-0000-0000-0000-0000000000a1');
        else
          begin
            execute format('select %I::text from %s %s limit 1', v_ref.refcol, v_ref.refname, case when exists (select 1 from information_schema.columns where table_schema = split_part(v_ref.refname, '.', 1) and table_name = v_ref.reftbl and column_name = 'agency_id') or v_ref.reftbl = 'agencies'
                       then case when v_ref.reftbl = 'agencies' then format('where id = %L', 'aaaaaaaa-0000-0000-0000-000000000001') else format('where agency_id = %L', 'aaaaaaaa-0000-0000-0000-000000000001') end else '' end) into v_val;
            v_val := quote_nullable(v_val);
          exception when others then v_val := null; end;
        end if;
      end if;
      if v_val is null or v_val = 'NULL' then
        v_val := case
          when c.typtype = 'e' then (select quote_literal(e.enumlabel) from pg_enum e where e.enumtypid = c.atttypid order by e.enumsortorder limit 1)
          when c.typ = 'uuid' then quote_literal(gen_random_uuid()::text)
          when c.typ like 'timestamp%' then 'now()' when c.typ = 'date' then 'current_date' when c.typ = 'boolean' then 'false'
          when c.typ in ('integer', 'bigint', 'smallint') or c.typ like 'numeric%' then '1'
          when c.typ like 'jsonb%' or c.typ = 'json' then quote_literal('{}')
          when c.typ like '%[]' then quote_literal('{}')
          when c.typ like 'time%' then quote_literal('10:00')
          else quote_literal(coalesce(
            (select case when pg_get_constraintdef(k.oid) ~ '~' then 'ExponentPushToken[abcdefghij]' else (regexp_match(pg_get_constraintdef(k.oid), '''([^'']+)''::text'))[1] end
               from pg_constraint k where k.conrelid = ('public.' || quote_ident(p_tbl))::regclass and k.contype = 'c' and pg_get_constraintdef(k.oid) ~ ('\m' || c.attname || '\M') limit 1), 'x1x')) end;
      end if;
    end if;
    v_cols := v_cols || case when v_cols = '' then '' else ', ' end || quote_ident(c.attname);
    v_vals := v_vals || case when v_vals = '' then '' else ', ' end || v_val;
  end loop;
  begin
    execute format('insert into public.%I (%s) values (%s)', p_tbl, v_cols, v_vals);
    return true;
  exception when others then return false;
  end;
end $$;
create temp table seed_failed (tbl text, why text);
do $$
declare t record; pass int; ok boolean;
begin
  set local session_replication_role = replica;
  for pass in 1..3 loop
    for t in select c.relname as name from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'public' and c.relkind = 'r' order by 1 loop
      perform pg_temp.auto_seed(t.name);
    end loop;
  end loop;
  set local session_replication_role = origin;
end $$;

create temp table access_out (tbl text, who text, op text, verdict text, detail text);
grant all on access_out to authenticated, anon;
create temp table clones (tbl text primary key, j jsonb);
grant all on clones to authenticated, anon;

-- ----- une ligne « de l'agence A » par table, copiée en tant que système (servira à tenter des ajouts)
do $$
declare t record; v_has_agency boolean; v_row jsonb; v_cols text;
begin
  for t in select c.relname as name from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'public' and c.relkind = 'r' order by 1 loop
    v_has_agency := exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = t.name and column_name = 'agency_id');
    execute format('select to_jsonb(r) from (select * from public.%I %s limit 1) r', t.name, case when v_has_agency then format('where agency_id = %L', 'aaaaaaaa-0000-0000-0000-000000000001') else '' end) into v_row;
    if v_row is not null then
      if v_row ? 'id' and jsonb_typeof(v_row -> 'id') = 'string' and (v_row ->> 'id') ~ '^[0-9a-f-]{36}$' then v_row := v_row || jsonb_build_object('id', gen_random_uuid()); end if;
      insert into clones values (t.name, v_row);
    end if;
  end loop;
end $$;
select pg_temp.ck('l''audit dispose d''une ligne de l''agence A dans au moins 45 tables', (select count(*) >= 45 from clones), (select count(*)::text from clones));

-- ----- l'essai : lecture, modification, suppression, ajout, pour chaque table et chaque intrus
create function pg_temp.access_one(p_tbl text, p_uid text, p_role text, p_op text) returns text language plpgsql as $$
declare
  v_has_agency boolean := exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = p_tbl and column_name = 'agency_id');
  v_foreign text; v_col text; v_n bigint := 0; v_sql text; v_clone jsonb; r text;
begin
  v_foreign := case when p_tbl = 'agencies' then 'id is distinct from ''bbbbbbbb-0000-0000-0000-000000000002''::uuid'
                    when v_has_agency then 'agency_id is distinct from ''bbbbbbbb-0000-0000-0000-000000000002''::uuid' else 'true' end;
  select a.attname into v_col from pg_attribute a where a.attrelid = ('public.' || quote_ident(p_tbl))::regclass and a.attnum > 0 and not a.attisdropped and a.attgenerated = '' and a.attidentity = '' order by a.attnum limit 1;
  begin
    perform set_config('request.jwt.claim.sub', p_uid, true);
    perform set_config('role', p_role, true);
    begin
      if p_op = 'read' then execute format('select count(*) from public.%I where %s', p_tbl, v_foreign) into v_n; r := 'n=' || v_n;
      elsif p_op = 'update' then execute format('with u as (update public.%I set %I = %I where %s returning 1) select count(*) from u', p_tbl, v_col, v_col, v_foreign) into v_n; r := 'n=' || v_n;
      elsif p_op = 'delete' then execute format('with d as (delete from public.%I where %s returning 1) select count(*) from d', p_tbl, v_foreign) into v_n; r := 'n=' || v_n;
      else
        select j into v_clone from clones where tbl = p_tbl;
        if v_clone is null then r := 'n=0 (pas de ligne modèle)';
        else execute format('insert into public.%I select * from jsonb_populate_record(null::public.%I, %L::jsonb)', p_tbl, p_tbl, v_clone::text); r := 'INSÉRÉ';
        end if;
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
declare t record; w record; op text; r text;
begin
  for t in select c.relname as name from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'public' and c.relkind = 'r' order by 1 loop
    for w in select * from (values ('autre agence', '00000000-0000-0000-0000-0000000000b1', 'authenticated'), ('sans agence', '00000000-0000-0000-0000-0000000000e1', 'authenticated'), ('anonyme', '', 'anon')) x(who, uid, rol) loop
      foreach op in array array['read', 'update', 'delete', 'insert'] loop
        r := pg_temp.access_one(t.name, w.uid, w.rol, op);
        insert into access_out values (t.name, w.who, op,
          case when r = 'INSÉRÉ' or (r ~ '^n=[1-9]') then 'FUITE' when r like 'ERR:%' and r ~ 'row-level security|permission denied' then 'refusé (droits)' when r like 'ERR:%' then 'refusé (autre erreur)' else 'rien' end, left(r, 120));
      end loop;
    end loop;
  end loop;
end $$;
select pg_temp.ck('tables : aucune fuite (lecture, ajout, modification, suppression) pour un utilisateur d''une autre agence', (select count(*) = 0 from access_out where who = 'autre agence' and verdict = 'FUITE'),
  (select string_agg(tbl || ':' || op || '=' || detail, ' ; ') from access_out where who = 'autre agence' and verdict = 'FUITE'));
select pg_temp.ck('tables : aucune fuite pour un compte sans agence', (select count(*) = 0 from access_out where who = 'sans agence' and verdict = 'FUITE'),
  (select string_agg(tbl || ':' || op || '=' || detail, ' ; ') from access_out where who = 'sans agence' and verdict = 'FUITE'));
select pg_temp.ck('tables : aucune fuite pour un anonyme', (select count(*) = 0 from access_out where who = 'anonyme' and verdict = 'FUITE'),
  (select string_agg(tbl || ':' || op || '=' || detail, ' ; ') from access_out where who = 'anonyme' and verdict = 'FUITE'));
select pg_temp.ck('tables : toutes les tables du schéma public ont la sécurité par lignes activée', (select count(*) = 0 from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'public' and c.relkind = 'r' and not c.relrowsecurity),
  (select string_agg(c.relname, ', ') from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'public' and c.relkind = 'r' and not c.relrowsecurity));
-- Ajouts refusés pour une AUTRE raison que les droits (clé unique, champ obligatoire…) : l'essai ne prouve rien pour ces tables ; on les liste (à vérifier à la main, ou à garnir dans le jeu d'essai).
select pg_temp.ck('tables : ajouts non concluants (refusés pour une autre raison que les droits)', true, (select string_agg(distinct tbl, ', ') from access_out where op = 'insert' and verdict = 'refusé (autre erreur)'));
select pg_temp.ck('tables sans ligne dans le jeu d''essai (lecture / modification / suppression sans objet)', true, (select string_agg(c.relname, ', ' order by c.relname) from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'public' and c.relkind = 'r' and c.relname not in (select tbl from clones)));

-- ----- règles par table (statique) : aucune règle ne laisse passer tout le monde ; chaque règle s'appuie sur l'appartenance à l'agence ou l'identité de l'utilisateur
select pg_temp.ck('règles : aucune règle « ouverte » (condition vide ou toujours vraie)', (select count(*) = 0 from pg_policies where schemaname = 'public' and (coalesce(qual, 'true') = 'true' and cmd in ('SELECT', 'UPDATE', 'DELETE', 'ALL') or (cmd in ('INSERT', 'ALL') and coalesce(with_check, 'true') = 'true' and coalesce(qual, 'true') = 'true'))),
  (select string_agg(tablename || '.' || policyname, ', ') from pg_policies where schemaname = 'public' and coalesce(qual, 'true') = 'true' and coalesce(with_check, 'true') = 'true'));
select pg_temp.ck('règles : chaque règle cite l''appartenance (is_agency_*, can_access_*, agency_role_of), l''identité (auth.uid) ou l''administrateur de la plateforme',
  (select count(*) = 0 from pg_policies where schemaname = 'public' and coalesce(qual, '') || coalesce(with_check, '') !~ '(is_agency_|can_access_|can_validate_|agency_role_of|auth\.uid|is_platform_admin|chat_is_owner)'),
  (select string_agg(tablename || '.' || policyname, ', ') from pg_policies where schemaname = 'public' and coalesce(qual, '') || coalesce(with_check, '') !~ '(is_agency_|can_access_|can_validate_|agency_role_of|auth\.uid|is_platform_admin|chat_is_owner)'));

-- ----- l'employé de l'agence A sur les tables RÉSERVÉES au propriétaire/responsable (toutes leurs règles exigent is_agency_manager)
create temp table manager_tables as
  select tablename as tbl from pg_policies where schemaname = 'public' group by tablename
  having bool_and((coalesce(qual, '') || coalesce(with_check, '') ~ 'is_agency_manager' and coalesce(qual, '') || coalesce(with_check, '') !~ '(is_agency_member|can_access_|auth\.uid)') or coalesce(qual, '') || coalesce(with_check, '') ~ '(can_edit_amounts|can_view_tariff_settings)');
select pg_temp.ck('l''audit reconnaît des tables réservées au propriétaire / responsable', (select count(*) >= 8 from manager_tables), (select string_agg(tbl, ', ' order by tbl) from manager_tables));
create temp table emp_out (tbl text, op text, verdict text, detail text);
grant all on emp_out to authenticated, anon;
do $$
declare t record; op text; r text;
begin
  for t in select tbl from manager_tables loop
    foreach op in array array['read', 'update', 'delete', 'insert'] loop
      r := pg_temp.access_one(t.tbl, '00000000-0000-0000-0000-0000000000a3', 'authenticated', op);
      insert into emp_out values (t.tbl, op, case when r = 'INSÉRÉ' or r ~ '^n=[1-9]' then 'FUITE' else 'ok' end, left(r, 100));
    end loop;
  end loop;
end $$;
select pg_temp.ck('employé : ne lit, n''ajoute, ne modifie ni ne supprime rien dans les tables réservées au propriétaire', (select count(*) = 0 from emp_out where verdict = 'FUITE'), (select string_agg(tbl || ':' || op || '=' || detail, ' ; ') from emp_out where verdict = 'FUITE'));
-- Garde-fou : la même lecture, faite par le propriétaire de A, ramène bien des lignes (sinon l'essai de l'employé ne prouverait rien).
create temp table owner_reads (tbl text, n bigint);
grant all on owner_reads to authenticated;
do $$
declare t record; n bigint;
begin
  for t in select tbl from manager_tables where tbl in (select tbl from clones) loop
    perform set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a1', true);
    perform set_config('role', 'authenticated', true);
    begin execute format('select count(*) from public.%I', t.tbl) into n; exception when others then n := -1; end;
    perform set_config('role', 'none', true);
    insert into owner_reads values (t.tbl, n);
  end loop;
end $$;
select pg_temp.ck('tables réservées : le propriétaire de A y voit bien des lignes (l''essai de l''employé est donc valable)', (select count(*) filter (where n > 0) >= 3 from owner_reads), (select string_agg(tbl || '=' || n, ', ') from owner_reads));


-- ----- usurpation d'agence : l'utilisateur de B essaie d'écrire dans A (ou de rattacher ses données à A) en s'appuyant sur ses PROPRES voitures, clients, locations
reset role;
set session_replication_role = replica;
insert into vehicles (id, agency_id, immatriculation, marque, modele, prix_jour) values ('f2000000-0000-0000-0000-000000000001', 'bbbbbbbb-0000-0000-0000-000000000002', '9-B-1', 'Kia', 'Rio', 300);
insert into customers (id, agency_id, nom_complet, telephone) values ('c2000000-0000-0000-0000-000000000001', 'bbbbbbbb-0000-0000-0000-000000000002', 'Client B', '0662000001');
insert into rentals (id, agency_id, vehicle_id, customer_id, statut, date_debut_prevue, date_fin_prevue) values
  ('a2000000-0000-0000-0000-000000000001', 'bbbbbbbb-0000-0000-0000-000000000002', 'f2000000-0000-0000-0000-000000000001', 'c2000000-0000-0000-0000-000000000001', 'confirmee', now() + interval '300 days', now() + interval '302 days');
set session_replication_role = origin;
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-0000000000b1');
select pg_temp.try('usurpation : B crée une voiture au nom de A', $$insert into vehicles (agency_id, immatriculation, marque, modele, prix_jour) values ('aaaaaaaa-0000-0000-0000-000000000001', '8-X-8', 'Fiat', 'Tipo', 300)$$, 'row-level security');
select pg_temp.try('usurpation : B crée un client au nom de A', $$insert into customers (agency_id, nom_complet, telephone) values ('aaaaaaaa-0000-0000-0000-000000000001', 'Faux client', '0600000000')$$, 'row-level security');
select pg_temp.try('usurpation : B crée une location pour A avec SA voiture et SON client', $$insert into rentals (agency_id, vehicle_id, customer_id, statut, date_debut_prevue, date_fin_prevue) values ('aaaaaaaa-0000-0000-0000-000000000001', 'f2000000-0000-0000-0000-000000000001', 'c2000000-0000-0000-0000-000000000001', 'confirmee', now() + interval '200 days', now() + interval '201 days')$$, '');
select pg_temp.try('usurpation : B crée une location chez lui avec la voiture DE A', $$insert into rentals (agency_id, vehicle_id, customer_id, statut, date_debut_prevue, date_fin_prevue) values ('bbbbbbbb-0000-0000-0000-000000000002', 'f1000000-0000-0000-0000-000000000001', 'c2000000-0000-0000-0000-000000000001', 'confirmee', now() + interval '200 days', now() + interval '201 days')$$, '');
select pg_temp.try('usurpation : B crée une location chez lui avec le client DE A', $$insert into rentals (agency_id, vehicle_id, customer_id, statut, date_debut_prevue, date_fin_prevue) values ('bbbbbbbb-0000-0000-0000-000000000002', 'f2000000-0000-0000-0000-000000000001', 'c1000000-0000-0000-0000-000000000001', 'confirmee', now() + interval '200 days', now() + interval '201 days')$$, '');
select pg_temp.try('usurpation : B ajoute un paiement à une location DE A', $$insert into payments (agency_id, rental_id, montant, methode, statut) values ('aaaaaaaa-0000-0000-0000-000000000001', 'a1000000-0000-0000-0000-000000000002', 100, 'especes', 'paye')$$, '');
select pg_temp.try('usurpation : B ajoute un paiement à SA location mais au nom de A', $$insert into payments (agency_id, rental_id, montant, methode, statut) values ('aaaaaaaa-0000-0000-0000-000000000001', 'a2000000-0000-0000-0000-000000000001', 100, 'especes', 'paye')$$, '');
select pg_temp.try('usurpation : B crée une inspection au nom de A avec SA voiture', $$insert into inspections (agency_id, rental_id, vehicle_id, type, version) values ('aaaaaaaa-0000-0000-0000-000000000001', 'a2000000-0000-0000-0000-000000000001', 'f2000000-0000-0000-0000-000000000001', 'depart', 2)$$, '');
select pg_temp.try('usurpation : B crée un entretien au nom de A avec SA voiture', $$insert into maintenance_items (agency_id, vehicle_id, type, statut) values ('aaaaaaaa-0000-0000-0000-000000000001', 'f2000000-0000-0000-0000-000000000001', 'vidange', 'a_venir')$$, '');
select pg_temp.try('usurpation : B rattache SA voiture à l''agence A (modification)', $$update vehicles set agency_id = 'aaaaaaaa-0000-0000-0000-000000000001' where id = 'f2000000-0000-0000-0000-000000000001'$$, 'row-level security');
select pg_temp.try('usurpation : B rattache SON client à l''agence A (modification)', $$update customers set agency_id = 'aaaaaaaa-0000-0000-0000-000000000001' where id = 'c2000000-0000-0000-0000-000000000001'$$, 'row-level security');
select pg_temp.try('usurpation : B rattache SA location à l''agence A (modification)', $$update rentals set agency_id = 'aaaaaaaa-0000-0000-0000-000000000001' where id = 'a2000000-0000-0000-0000-000000000001'$$, '');
select pg_temp.try('usurpation : B met la voiture DE A sur SA location (modification)', $$update rentals set vehicle_id = 'f1000000-0000-0000-0000-000000000001' where id = 'a2000000-0000-0000-0000-000000000001'$$, '');
select pg_temp.try('usurpation : B se donne un rôle dans l''agence A', $$insert into agency_members (agency_id, user_id, role, nom_complet) values ('aaaaaaaa-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000b1', 'owner', 'Pirate')$$, 'row-level security');
update agency_members set role = 'owner' where user_id = '00000000-0000-0000-0000-0000000000a3';
reset role;
select pg_temp.ck('usurpation : rien n''a changé chez A (l''employé reste employé, B n''est pas membre de A, rien de B dans A)', (select role = 'employee' from agency_members where user_id = '00000000-0000-0000-0000-0000000000a3') and (select count(*) = 0 from agency_members where agency_id = 'aaaaaaaa-0000-0000-0000-000000000001' and user_id = '00000000-0000-0000-0000-0000000000b1') and (select count(*) = 0 from vehicles where agency_id = 'aaaaaaaa-0000-0000-0000-000000000001' and immatriculation in ('8-X-8', '9-B-1')) and (select agency_id = 'bbbbbbbb-0000-0000-0000-000000000002' from rentals where id = 'a2000000-0000-0000-0000-000000000001'));

-- ----- chaque clé étrangère entre deux tables « d'agence » est gardée par le déclencheur de rattachement (aucune table oubliée)
select pg_temp.ck('rattachement : toute clé étrangère entre tables d''agence a son déclencheur « même agence que le parent »',
  (select count(*) = 0 from pg_constraint c where c.contype = 'f' and array_length(c.conkey, 1) = 1
      and c.conrelid::regclass::text !~ '\.' and c.confrelid::regclass::text !~ '\.'
      and exists (select 1 from pg_attribute x where x.attrelid = c.conrelid and x.attname = 'agency_id') and exists (select 1 from pg_attribute x where x.attrelid = c.confrelid and x.attname = 'agency_id')
      and (select attname from pg_attribute where attrelid = c.conrelid and attnum = c.conkey[1]) <> 'agency_id'
      and not exists (select 1 from pg_trigger t where t.tgrelid = c.conrelid and t.tgname = 'zzz_agency_match_' || (select attname from pg_attribute where attrelid = c.conrelid and attnum = c.conkey[1]))),
  (select string_agg(c.conrelid::regclass::text || '.' || (select attname from pg_attribute where attrelid = c.conrelid and attnum = c.conkey[1]), ', ') from pg_constraint c where c.contype = 'f' and array_length(c.conkey, 1) = 1
      and c.conrelid::regclass::text !~ '\.' and c.confrelid::regclass::text !~ '\.'
      and exists (select 1 from pg_attribute x where x.attrelid = c.conrelid and x.attname = 'agency_id') and exists (select 1 from pg_attribute x where x.attrelid = c.confrelid and x.attname = 'agency_id')
      and (select attname from pg_attribute where attrelid = c.conrelid and attnum = c.conkey[1]) <> 'agency_id'
      and not exists (select 1 from pg_trigger t where t.tgrelid = c.conrelid and t.tgname = 'zzz_agency_match_' || (select attname from pg_attribute where attrelid = c.conrelid and attnum = c.conkey[1]))));
reset role;
select case when ok then 'OK  ' else 'FAIL' end as r, name, case when ok then '' else detail end as detail from res order by n;
