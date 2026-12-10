-- Tests SQL : réglages « voir / modifier les montants » (migration 0126) et statut affiché d'une location.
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
insert into agencies (id, nom, created_by) values ('aaaaaaaa-0000-0000-0000-000000000001', 'Agence A', '00000000-0000-0000-0000-0000000000a1');
insert into agency_members (agency_id, user_id, role, nom_complet) values
  ('aaaaaaaa-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000a1', 'owner', 'Propriétaire'),
  ('aaaaaaaa-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000b1', 'manager', 'Responsable'),
  ('aaaaaaaa-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000c1', 'employee', 'Employé');
set session_replication_role = origin;

set role authenticated;
-- Valeurs par défaut (aucune ligne de politique) : responsable voit et modifie, employé ni l'un ni l'autre.
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a1');
select pg_temp.ck('défaut : propriétaire voit', can_see_amounts('aaaaaaaa-0000-0000-0000-000000000001'));
select pg_temp.ck('défaut : propriétaire modifie', can_edit_amounts('aaaaaaaa-0000-0000-0000-000000000001'));
select pg_temp.as_user('00000000-0000-0000-0000-0000000000b1');
select pg_temp.ck('défaut : responsable voit', can_see_amounts('aaaaaaaa-0000-0000-0000-000000000001'));
select pg_temp.ck('défaut : responsable modifie', can_edit_amounts('aaaaaaaa-0000-0000-0000-000000000001'));
select pg_temp.as_user('00000000-0000-0000-0000-0000000000c1');
select pg_temp.ck('défaut : employé ne voit pas', not can_see_amounts('aaaaaaaa-0000-0000-0000-000000000001'));
select pg_temp.ck('défaut : employé ne modifie pas', not can_edit_amounts('aaaaaaaa-0000-0000-0000-000000000001'));
select pg_temp.as_user('00000000-0000-0000-0000-0000000000d1');
select pg_temp.ck('étranger à l’agence : ni voir ni modifier', not can_see_amounts('aaaaaaaa-0000-0000-0000-000000000001') and not can_edit_amounts('aaaaaaaa-0000-0000-0000-000000000001'));

-- Seul le propriétaire règle.
select pg_temp.as_user('00000000-0000-0000-0000-0000000000b1');
select pg_temp.try('responsable : ne peut pas régler', $$select set_amount_permissions('aaaaaaaa-0000-0000-0000-000000000001', 'employee', true, true)$$, 'not_allowed');
select pg_temp.as_user('00000000-0000-0000-0000-0000000000c1');
select pg_temp.try('employé : ne peut pas régler', $$select set_amount_permissions('aaaaaaaa-0000-0000-0000-000000000001', 'employee', true, true)$$, 'not_allowed');
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a1');
select pg_temp.try('rôle inconnu refusé', $$select set_amount_permissions('aaaaaaaa-0000-0000-0000-000000000001', 'owner', true, true)$$, 'invalid_role');

-- Employé : voir seulement.
select pg_temp.try('propriétaire : employés voient, ne modifient pas', $$select set_amount_permissions('aaaaaaaa-0000-0000-0000-000000000001', 'employee', true, false)$$);
select pg_temp.as_user('00000000-0000-0000-0000-0000000000c1');
select pg_temp.ck('employé voit', can_see_amounts('aaaaaaaa-0000-0000-0000-000000000001'));
select pg_temp.ck('employé ne modifie pas', not can_edit_amounts('aaaaaaaa-0000-0000-0000-000000000001'));
-- Employé : voir + modifier.
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a1');
select pg_temp.try('propriétaire : employés voient et modifient', $$select set_amount_permissions('aaaaaaaa-0000-0000-0000-000000000001', 'employee', true, true)$$);
select pg_temp.as_user('00000000-0000-0000-0000-0000000000c1');
select pg_temp.ck('employé voit et modifie', can_see_amounts('aaaaaaaa-0000-0000-0000-000000000001') and can_edit_amounts('aaaaaaaa-0000-0000-0000-000000000001'));
-- « Modifier » suppose « voir » : désactiver « voir » désactive aussi « modifier ».
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a1');
select pg_temp.try('propriétaire : voir=non, modifier=oui → modifier forcé à non', $$select set_amount_permissions('aaaaaaaa-0000-0000-0000-000000000001', 'employee', false, true)$$);
select pg_temp.as_user('00000000-0000-0000-0000-0000000000c1');
select pg_temp.ck('employé : ni voir ni modifier', not can_see_amounts('aaaaaaaa-0000-0000-0000-000000000001') and not can_edit_amounts('aaaaaaaa-0000-0000-0000-000000000001'));
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a1');
select pg_temp.try('contrainte : écriture directe incohérente refusée', $$update agency_departure_policies set employees_can_see_amounts = false, employees_can_edit_amounts = true where agency_id = 'aaaaaaaa-0000-0000-0000-000000000001'$$, 'amounts_edit_implies_see');
-- Responsables : on peut les restreindre ; le propriétaire garde tout.
select pg_temp.try('propriétaire : responsables ne voient plus', $$select set_amount_permissions('aaaaaaaa-0000-0000-0000-000000000001', 'manager', false, false)$$);
select pg_temp.ck('propriétaire voit toujours tout', can_see_amounts('aaaaaaaa-0000-0000-0000-000000000001') and can_edit_amounts('aaaaaaaa-0000-0000-0000-000000000001'));
select pg_temp.as_user('00000000-0000-0000-0000-0000000000b1');
select pg_temp.ck('responsable restreint : ni voir ni modifier', not can_see_amounts('aaaaaaaa-0000-0000-0000-000000000001') and not can_edit_amounts('aaaaaaaa-0000-0000-0000-000000000001'));

-- Statut affiché. « Maintenant » = jeudi 10 décembre 2026, 15:21 heure du Maroc. Les cas limites sont écrits en heure locale (indépendant des données de fuseau du serveur).
reset role;
create function pg_temp.st(statut text, debut text, fin text, depart text, caution_ouverte boolean) returns text language sql as $$
  select public.rental_display_status(statut, debut::timestamptz, fin::timestamptz, depart::timestamptz, caution_ouverte, (timestamp '2026-12-10 15:21' at time zone 'Africa/Casablanca')) $$;
create function pg_temp.loc(t text) returns text language sql as $$ select ((t::timestamp) at time zone 'Africa/Casablanca')::text $$;
select pg_temp.ck('statut : 24–31 déc. marquée en cours (départ en avance) → à venir', pg_temp.st('en_cours', '2026-12-24 09:00+00', '2026-12-31 18:00+00', '2026-12-09 10:00+00', false) = 'a_venir');
select pg_temp.ck('statut : en cours sans date de départ réelle, début futur → à venir', pg_temp.st('en_cours', '2026-12-24 09:00+00', '2026-12-31 18:00+00', null, false) = 'a_venir');
select pg_temp.ck('statut : octobre jamais rendue → en retard', pg_temp.st('en_cours', '2026-10-01 09:00+00', '2026-10-08 18:00+00', '2026-10-01 09:10+00', false) = 'en_retard');
select pg_temp.ck('statut : retour prévu aujourd’hui plus tard → retour aujourd’hui', pg_temp.st('en_cours', '2026-12-06 11:00+00', pg_temp.loc('2026-12-10 23:30'), '2026-12-06 11:05+00', false) = 'retour_aujourdhui');
select pg_temp.ck('statut : retour prévu aujourd’hui mais déjà passé → en retard', pg_temp.st('en_cours', '2026-12-06 11:00+00', pg_temp.loc('2026-12-10 09:00'), '2026-12-06 11:05+00', false) = 'en_retard');
select pg_temp.ck('statut : retour dans quelques jours → sur la route', pg_temp.st('en_cours', '2026-12-08 09:00+00', '2026-12-14 17:00+00', '2026-12-08 09:05+00', false) = 'sur_la_route');
select pg_temp.ck('statut : retour prévu à 00:30 le 11 déc. (heure du Maroc) → pas « aujourd’hui »', pg_temp.st('en_cours', '2026-12-08 09:00+00', pg_temp.loc('2026-12-11 00:30'), '2026-12-08 09:05+00', false) = 'sur_la_route');
select pg_temp.ck('statut : début prévu à 00:30 le 11 déc. (heure du Maroc), minuit passé de peu → à venir', pg_temp.st('en_cours', pg_temp.loc('2026-12-11 00:30'), '2026-12-14 17:00+00', pg_temp.loc('2026-12-11 00:35'), false) = 'a_venir');
select pg_temp.ck('statut : confirmée → à venir', pg_temp.st('confirmee', '2026-12-24 09:00+00', '2026-12-31 18:00+00', null, false) = 'a_venir');
select pg_temp.ck('statut : en attente de confirmation → à venir', pg_temp.st('en_attente_confirmation', '2026-12-24 09:00+00', '2026-12-31 18:00+00', null, false) = 'a_venir');
select pg_temp.ck('statut : terminée avec caution à résoudre → à clôturer', pg_temp.st('terminee', '2026-12-02 09:00+00', '2026-12-09 17:00+00', '2026-12-02 09:05+00', true) = 'a_cloturer');
select pg_temp.ck('statut : terminée caution résolue → terminée', pg_temp.st('terminee', '2026-12-02 09:00+00', '2026-12-09 17:00+00', '2026-12-02 09:05+00', false) = 'terminee');
select pg_temp.ck('statut : annulée → annulée', pg_temp.st('annulee', '2026-12-24 09:00+00', '2026-12-31 18:00+00', null, true) = 'annulee');

select case when ok then 'OK  ' else 'FAIL' end as r, name, case when ok then '' else detail end as detail from res order by n;
