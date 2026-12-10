-- Tests SQL : remise, frais et libellés réservés au responsable (migration 0087). Un employé est refusé, le propriétaire et
-- le responsable sont acceptés, à la création comme à la modification. Vérifie aussi `caution_mode`.
-- À exécuter sur une base locale APRÈS supabase/tests/run-local.sh (stub + migrations).

\set ON_ERROR_STOP off
create temp table res (n serial, name text, ok boolean, detail text);
grant all on res to authenticated;
grant usage, select on sequence res_n_seq to authenticated;

create function pg_temp.as_user(u text) returns void language plpgsql as $$
begin perform set_config('request.jwt.claim.sub', u, false); end $$;
create function pg_temp.ck(label text, cond boolean, detail text default '') returns void
language plpgsql as $$ begin insert into res(name, ok, detail) values (label, coalesce(cond, false), detail); end $$;
create function pg_temp.try(label text, stmt text, expect text default null) returns void
language plpgsql as $$
begin
  begin
    execute stmt;
    insert into res(name, ok, detail) values (label, expect is null, case when expect is null then '' else 'aucune erreur (attendu : ' || expect || ')' end);
  exception when others then
    insert into res(name, ok, detail)
    values (label, expect is not null and sqlerrm like '%' || expect || '%', sqlerrm);
  end;
end $$;
grant execute on function pg_temp.as_user(text), pg_temp.ck(text, boolean, text), pg_temp.try(text, text, text) to authenticated;

set session_replication_role = replica;
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000a1', 'owner@x.test'),
  ('00000000-0000-0000-0000-0000000000a2', 'manager@x.test'),
  ('00000000-0000-0000-0000-0000000000a3', 'employee@x.test');
insert into agencies (id, nom, created_by) values ('aaaaaaaa-0000-0000-0000-000000000001', 'Agence A', '00000000-0000-0000-0000-0000000000a1');
insert into agency_members (agency_id, user_id, role, nom_complet) values
  ('aaaaaaaa-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000a1', 'owner', 'Owner'),
  ('aaaaaaaa-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000a2', 'manager', 'Manager'),
  ('aaaaaaaa-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000a3', 'employee', 'Employee');
insert into customers (id, agency_id, nom_complet, telephone) values ('c1000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'Client Un', '0661000001');
insert into vehicles (id, agency_id, immatriculation, marque, modele, prix_jour) values
  ('f1000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', '1-A-1', 'Dacia', 'Logan', 300);
set session_replication_role = origin;

create function pg_temp.ins(id text, day int, extra_cols text default '', extra_vals text default '') returns text language sql as $$
  select format($f$insert into rentals (id, agency_id, vehicle_id, customer_id, statut, date_debut_prevue, date_fin_prevue %s)
    values ('%s', 'aaaaaaaa-0000-0000-0000-000000000001', 'f1000000-0000-0000-0000-000000000001', 'c1000000-0000-0000-0000-000000000001', 'en_attente_confirmation',
            timestamptz '2030-06-%s 09:00+01', timestamptz '2030-06-%s 18:00+01' %s)$f$, extra_cols, id, lpad(day::text, 2, '0'), lpad(day::text, 2, '0'), extra_vals) $$;

set role authenticated;

-- ----- employé
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a3');
select pg_temp.try('employé : une location sans remise ni frais est acceptée', pg_temp.ins('e1000000-0000-0000-0000-000000000001', 1));
select pg_temp.try('employé : une remise est refusée', pg_temp.ins('e1000000-0000-0000-0000-000000000002', 2, ', remise_montant', ', 50'), 'amounts_edit_not_allowed');
select pg_temp.try('employé : des frais sont refusés', pg_temp.ins('e1000000-0000-0000-0000-000000000003', 3, ', frais_supplementaires', ', 80'), 'amounts_edit_not_allowed');
select pg_temp.try('employé : un libellé de remise est refusé', pg_temp.ins('e1000000-0000-0000-0000-000000000004', 4, ', remise_libelle', ', ''Client fidèle'''), 'amounts_edit_not_allowed');
select pg_temp.try('employé : un libellé de frais est refusé', pg_temp.ins('e1000000-0000-0000-0000-000000000005', 5, ', frais_libelle', ', ''Siège bébé'''), 'amounts_edit_not_allowed');
select pg_temp.try('employé : l''acompte et la caution restent libres (valeurs par défaut)', pg_temp.ins('e1000000-0000-0000-0000-000000000006', 6, ', acompte_prevu, caution_montant', ', 0, 2000'));
select pg_temp.try('employé : modifier une remise est refusé', $$reset role; update rentals set remise_montant = 20 where id = 'e1000000-0000-0000-0000-000000000001'; set role authenticated$$, 'amounts_edit_not_allowed');
select pg_temp.try('employé : modifier des frais est refusé', $$reset role; update rentals set frais_supplementaires = 20 where id = 'e1000000-0000-0000-0000-000000000001'; set role authenticated$$, 'amounts_edit_not_allowed');
select pg_temp.try('employé : modifier les notes reste possible', $$update rentals set notes = 'RAS' where id = 'e1000000-0000-0000-0000-000000000001'$$);
select pg_temp.try('employé : réécrire les mêmes montants (prolonger) reste possible', $$reset role; update rentals set remise_montant = 0, frais_supplementaires = 0 where id = 'e1000000-0000-0000-0000-000000000001'; set role authenticated$$);

-- ----- propriétaire
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a1');
select pg_temp.try('propriétaire : remise, frais et libellés acceptés', pg_temp.ins('e2000000-0000-0000-0000-000000000001', 11, ', remise_montant, remise_libelle, frais_supplementaires, frais_libelle', ', 100, ''Client fidèle'', 50, ''Livraison'''));
select pg_temp.try('propriétaire : peut modifier une réservation créée par un employé', $$reset role; update rentals set remise_montant = 30, remise_libelle = 'Geste commercial' where id = 'e1000000-0000-0000-0000-000000000001'; set role authenticated$$);

-- ----- responsable
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a2');
select pg_temp.try('responsable : remise et frais acceptés', pg_temp.ins('e3000000-0000-0000-0000-000000000001', 12, ', remise_montant, frais_supplementaires', ', 40, 60'));
select pg_temp.try('responsable : peut modifier les frais', $$reset role; update rentals set frais_supplementaires = 90 where id = 'e3000000-0000-0000-0000-000000000001'; set role authenticated$$);

reset role;
-- ----- caution_mode
select pg_temp.ck('caution_mode : carte par défaut', (select caution_mode from rentals where id = 'e1000000-0000-0000-0000-000000000001') = 'carte');
select pg_temp.try('caution_mode : espèces accepté', $$update rentals set caution_mode = 'especes' where id = 'e1000000-0000-0000-0000-000000000001'$$);
select pg_temp.try('caution_mode : valeur inconnue refusée', $$update rentals set caution_mode = 'cheque' where id = 'e1000000-0000-0000-0000-000000000001'$$, 'rentals_caution_mode_check');
-- sans utilisateur connecté (jobs, service interne) : pas de restriction
select pg_temp.as_user('');
select pg_temp.try('sans utilisateur (service) : aucune restriction', $$update rentals set remise_montant = 5 where id = 'e3000000-0000-0000-0000-000000000001'$$);

select case when ok then 'OK  ' else 'FAIL' end as r, name, case when ok then '' else detail end as detail from res order by n;
