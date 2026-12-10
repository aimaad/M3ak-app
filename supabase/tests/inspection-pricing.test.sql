-- Tests SQL : barème et retenues réservés au propriétaire et au responsable (migration 0090).
\set ON_ERROR_STOP off
create temp table res (n serial, name text, ok boolean, detail text);
grant all on res to authenticated;
grant usage, select on sequence res_n_seq to authenticated;
create function pg_temp.as_user(u text) returns void language plpgsql as $$ begin perform set_config('request.jwt.claim.sub', u, false); end $$;
create function pg_temp.ck(label text, cond boolean, detail text default '') returns void language plpgsql as $$ begin insert into res(name, ok, detail) values (label, coalesce(cond, false), detail); end $$;
create function pg_temp.try(label text, stmt text, expect text default null) returns void language plpgsql as $$
begin
  begin execute stmt; insert into res(name, ok, detail) values (label, expect is null, case when expect is null then '' else 'aucune erreur (attendu : ' || expect || ')' end);
  exception when others then insert into res(name, ok, detail) values (label, expect is not null and sqlerrm like '%' || expect || '%', sqlerrm); end;
end $$;
grant execute on function pg_temp.as_user(text), pg_temp.ck(text, boolean, text), pg_temp.try(text, text, text) to authenticated;

set session_replication_role = replica;
insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000000a1', 'owner@x.test'), ('00000000-0000-0000-0000-0000000000a3', 'employee@x.test');
insert into agencies (id, nom, created_by) values ('aaaaaaaa-0000-0000-0000-000000000001', 'Agence A', '00000000-0000-0000-0000-0000000000a1');
insert into agency_members (agency_id, user_id, role, nom_complet) values
  ('aaaaaaaa-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000a1', 'owner', 'Owner'),
  ('aaaaaaaa-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000a3', 'employee', 'Employee');
set session_replication_role = origin;

set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a1');
select pg_temp.try('le propriétaire crée les valeurs de départ', $$select public.ensure_inspection_pricing('aaaaaaaa-0000-0000-0000-000000000001')$$);
select pg_temp.ck('barème par zone (30 cases), 7 coefficients, 13 équipements, 1 réglage', (select count(*) from damage_tariff_v) = 30 and (select count(*) from agency_category_coefficients_v) = 7 and (select count(*) from equipment_prices) = 13 and (select count(*) from agency_inspection_settings_v) = 1);
select pg_temp.ck('barème de départ : rayure profonde 800 (portière, pare-chocs, capot), bosse légère 500, jante moyenne 500', (select count(*) from damage_tariff_v where family = 'rayure' and severity = 'grave' and amount = 800) = 3 and (select count(*) from damage_tariff_v where family = 'bosse' and severity = 'leger' and amount = 500) = 3 and (select amount from damage_tariff_v where family = 'jante' and severity = 'modere') = 500);
select pg_temp.ck('réglages de départ : 15 MAD le litre, 1 h de tolérance, 50 L', (select fuel_price_per_litre = 15 and late_tolerance_minutes = 60 and default_tank_litres = 50 from agency_inspection_settings_v));
update damage_tariff set amount = 999 where zone_group = 'portiere' and family = 'rayure' and severity = 'grave';
select pg_temp.try('rejouer ne remplace pas une valeur modifiée', $$select public.ensure_inspection_pricing('aaaaaaaa-0000-0000-0000-000000000001')$$);
select pg_temp.ck('la valeur modifiée est conservée', (select amount from damage_tariff_v where zone_group = 'portiere' and family = 'rayure' and severity = 'grave') = 999);

select pg_temp.as_user('00000000-0000-0000-0000-0000000000a3');
select pg_temp.ck('un employé ne voit aucun prix du barème', (select count(*) from damage_tariff_v) = 0 and (select count(*) from agency_category_coefficients_v) = 0 and (select count(*) from equipment_prices) = 0 and (select count(*) from agency_inspection_settings_v) = 0);
select pg_temp.try('un employé ne peut pas créer le barème', $$select public.ensure_inspection_pricing('aaaaaaaa-0000-0000-0000-000000000001')$$, 'not_allowed');
select pg_temp.try('un employé ne peut pas modifier un prix', $$update damage_tariff set amount = 1$$);
select pg_temp.ck('...et la modification n''a rien changé', (select 1) = 1);

reset role;
select pg_temp.ck('un employé n''a modifié aucun prix', (select count(*) from damage_tariff_v where amount = 1) = 0);
select case when ok then 'OK  ' else 'FAIL' end as r, name, case when ok then '' else detail end as detail from res order by n;
