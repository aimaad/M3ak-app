# Sécurité : détecter l'exploitation de la faille « responsable = NULL » (corrigée par les migrations 0102 et 0103)

**La faille.** Avant la migration 0102, `is_agency_manager(agence)` renvoyait `NULL` (et non `false`) pour quelqu'un qui n'est pas membre de l'agence.
Dans les 17 fonctions ci-dessous, le contrôle `if not is_agency_manager(...) then raise exception` ne levait donc **aucune erreur** pour un utilisateur connecté d'une autre agence
(ou d'un compte sans agence) : la fonction s'exécutait. Il fallait pour cela un compte connecté et l'identifiant (uuid, impossible à deviner) de l'agence ou de la location visée.

Fonctions concernées : `add_agency_equipment`, `adjust_settlement_line`, `compute_deposit_settlement`, `ensure_agency_equipment`, `ensure_inspection_pricing`, `late_extension_quote` (lecture),
`reference_tariff_for_agency` (lecture), `resend_agency_invite`, `reset_agency_equipment`, `reset_damage_prices`, `revoke_agency_invite`, `set_settlement_line_enabled`, `set_settlement_report`,
`sign_settlement`, `skip_inspection`, `validate_inspection_state`, `validate_settlement`.

Deuxième défaut corrigé par 0103 : 7 fonctions d'aide répondaient pour n'importe quelle agence (`late_extension_quote`, `member_display_name`, `inspection_gate`, `effective_due_rules`,
`accessory_available`, `vehicle_open_rentals`, `agency_has_access`), certaines même à un visiteur anonyme (`inspection_gate`, `agency_has_access`). Ces fonctions ne font que lire.

> À lancer dans l'éditeur SQL de Supabase (lecture seule : aucune de ces requêtes ne modifie quoi que ce soit).

## 1. Qui a agi sur une agence dont il n'est pas membre ? (journal d'activité)

```sql
select l.created_at, a.nom as agence_visee, l.action, l.target_label, l.details,
       l.actor_id, u.email as auteur_email, l.actor_name,
       (select string_agg(a2.nom || ' (' || m.role || ')', ', ') from public.agency_members m join public.agencies a2 on a2.id = m.agency_id where m.user_id = l.actor_id) as vraies_agences
from public.agency_audit_log l
left join public.agencies a on a.id = l.agency_id
left join auth.users u on u.id = l.actor_id
where l.actor_id is not null
  and not exists (select 1 from public.agency_members m where m.agency_id = l.agency_id and m.user_id = l.actor_id)
order by l.created_at desc;
```
Une ligne = une action enregistrée au nom d'un utilisateur qui n'est **plus** (ou n'a jamais été) membre de l'agence. Un ancien employé retiré légitimement apparaît aussi :
regardez la colonne `vraies_agences` (vide si le compte n'a plus aucune agence) et la date.

## 2. Les mêmes contrôles sur toutes les tables à « auteur » (retenues, signatures, réglages…)

```sql
with cols as (
  select c.table_name, c.column_name
  from information_schema.columns c
  join information_schema.columns a on a.table_schema = c.table_schema and a.table_name = c.table_name and a.column_name = 'agency_id'
  where c.table_schema = 'public'
    and c.column_name in ('created_by', 'updated_by', 'validated_by', 'adjusted_by', 'added_by', 'actor_id', 'enabled_by', 'skipped_by', 'confirmed_by')
    and c.table_name in (select table_name from information_schema.tables where table_schema = 'public' and table_type = 'BASE TABLE')
)
select table_name, column_name,
       (xpath('/row/n/text()', query_to_xml(format(
         'select count(*) as n from public.%I t where t.%I is not null and not exists (select 1 from public.agency_members m where m.agency_id = t.agency_id and m.user_id = t.%I)',
         table_name, column_name, column_name), false, true, '')))[1]::text::int as lignes_suspectes
from cols order by lignes_suspectes desc, table_name;
```
Toute ligne avec `lignes_suspectes > 0` mérite un détail. Exemple (remplacez la table et la colonne) :

```sql
select t.*, u.email
from public.deposit_settlements t
left join auth.users u on u.id = t.validated_by
where t.validated_by is not null
  and not exists (select 1 from public.agency_members m where m.agency_id = t.agency_id and m.user_id = t.validated_by);
```
Tables les plus parlantes : `deposit_settlements` (`validated_by`), `deposit_settlement_lines` (`adjusted_by`), `inspection_audit` (`actor_id`, `at`), `inspections` (`skipped_by`),
`agency_inspection_settings` et `agency_departure_policies` (`updated_by`), `agency_invites` (`created_by`).

## 3. Ce que les fonctions « silencieuses » ont pu laisser sans auteur

`ensure_*` et `reset_*` ne gardent pas d'auteur. Les contrôles utiles :

```sql
-- Retenues sans inspection de retour validée (une retenue ne se crée que pour un retour) : à comparer avec ce que les agences ont réellement fait
select s.id, a.nom as agence, s.created_at, s.validated_by, s.validated_at
from public.deposit_settlements s join public.agencies a on a.id = s.agency_id
order by s.created_at desc limit 200;

-- Invitations révoquées ou renvoyées récemment (par qui ? voir le journal d'activité, requête 1)
select i.agency_id, a.nom, i.email, i.created_by, i.created_at, i.revoked_at
from public.agency_invites i join public.agencies a on a.id = i.agency_id
order by coalesce(i.revoked_at, i.created_at) desc limit 100;

-- Agences dont le barème ou les équipements ont été remis par défaut (barème : l'historique est écrit depuis 0102 ; avant, rien)
select agency_id, reason, saved_at, saved_by from public.damage_tariff_history order by saved_at desc;
```

## 4. Journaux Supabase (Log Explorer)

Tableau de bord Supabase → **Logs** (Logs & Analytics) → **Log Explorer** (ou « Logs Explorer »). La durée de conservation dépend du forfait (1 jour en gratuit, 7 jours en Pro, plus en Team) :
au-delà, les appels passés ne sont plus consultables ; seules les requêtes 1 à 3 restent utiles.

**Appels de ces fonctions** (journal « API Edge » : une ligne par appel REST ; les fonctions se lancent par `/rest/v1/rpc/<nom>`) :

```sql
select cast(timestamp as datetime) as quand, r.method, r.path, resp.status_code, event_message
from edge_logs
cross join unnest(metadata) as m
cross join unnest(m.request) as r
cross join unnest(m.response) as resp
where r.path like '%/rest/v1/rpc/%'
  and regexp_contains(r.path, r'/rpc/(add_agency_equipment|adjust_settlement_line|compute_deposit_settlement|ensure_agency_equipment|ensure_inspection_pricing|late_extension_quote|reference_tariff_for_agency|resend_agency_invite|reset_agency_equipment|reset_damage_prices|revoke_agency_invite|set_settlement_line_enabled|set_settlement_report|sign_settlement|skip_inspection|validate_inspection_state|validate_settlement)')
order by timestamp desc
limit 1000;
```
* Une réponse `200` ou `204` est un appel **réussi** ; `4xx/5xx` = refusé ou en erreur (avant la correction, un étranger obtenait `200`).
* Le journal API ne montre pas le contenu de l'appel (le corps), mais la ligne contient l'adresse IP et, dans `metadata`, l'identité du jeton. Pour afficher l'utilisateur, ajoutez
  `cross join unnest(r.sb) as sb cross join unnest(sb.jwt) as jwt cross join unnest(jwt.authorization) as auth` puis sélectionnez `auth.payload` : si la structure de votre projet diffère,
  ouvrez une ligne (clic sur la ligne → JSON) et repérez le champ `sub` du jeton. Cet identifiant `sub` est l'`id` du compte dans `auth.users`.
* Recoupez ensuite : `select id, email from auth.users where id = '<sub>'` puis `select * from public.agency_members where user_id = '<sub>'` pour voir sa vraie agence, et comparez avec l'agence visée par l'appel
  (le journal d'activité, requête 1, donne l'agence visée quand l'action y est écrite).

**Appels directs à la base** (journal « Postgres ») : il ne garde par défaut que les erreurs et les requêtes lentes. Pour garder désormais la trace de chaque appel de fonction, activez l'extension
`pgaudit` (Database → Extensions) puis `alter role authenticator set pgaudit.log = 'function';` : les appels futurs apparaîtront dans `postgres_logs` avec l'utilisateur et le texte de l'appel.

## 5. Contrôles automatiques permanents (à lancer avant chaque mise en production)

`./supabase/tests/run-local.sh` (base PostgreSQL locale) rejoue toutes les migrations puis tous les tests, dont trois audits qui parcourent le CATALOGUE : une nouvelle fonction, table ou bucket est donc testé(e) sans rien ajouter.
* `security-audit` : chaque fonction appelable, depuis une autre agence, un compte sans agence et un anonyme.
* `table-access` : chaque table (lecture, ajout, modification, suppression), l'usurpation d'agence, l'employé sur les tables réservées.
* `storage-access` : chaque bucket (lecture, ajout, remplacement, suppression), les fichiers scellés, les chemins lus par le serveur.

## 6. Lignes créées avec une agence différente de celle de leur parent (avant la migration 0104)

Avant 0104, la règle d'ajout de plusieurs tables ne vérifiait que le parent (voiture, location, inspection…), pas l'agence écrite dans la ligne. Cette requête compte, pour CHAQUE clé étrangère
entre deux tables d'agence (inspections, entretiens, paiements, contrats, cautions, photos, dommages, échéances… et toutes les autres), les lignes dont l'agence n'est pas celle du parent.
**À lancer AVANT d'appliquer 0104** (après, les nouvelles lignes sont bloquées ; les anciennes restent, elles, visibles ici) :

```sql
with fks as (
  select (select relname from pg_class where oid = c.conrelid) as child, a.attname as fk_col,
         (select relname from pg_class where oid = c.confrelid) as parent, pa.attname as parent_col
  from pg_constraint c
  join pg_attribute a on a.attrelid = c.conrelid and a.attnum = c.conkey[1]
  join pg_attribute pa on pa.attrelid = c.confrelid and pa.attnum = c.confkey[1]
  where c.contype = 'f' and array_length(c.conkey, 1) = 1 and a.attname <> 'agency_id'
    and (select relnamespace::regnamespace::text from pg_class where oid = c.conrelid) = 'public'
    and (select relnamespace::regnamespace::text from pg_class where oid = c.confrelid) = 'public'
    and exists (select 1 from pg_attribute x where x.attrelid = c.conrelid and x.attname = 'agency_id' and not x.attisdropped)
    and exists (select 1 from pg_attribute x where x.attrelid = c.confrelid and x.attname = 'agency_id' and not x.attisdropped)
)
select child as table_enfant, fk_col as colonne, parent as table_parent,
       (xpath('/row/n/text()', query_to_xml(format(
         'select count(*) as n from public.%I t join public.%I p on p.%I = t.%I where t.agency_id is distinct from p.agency_id',
         child, parent, parent_col, fk_col), false, true, '')))[1]::text::int as lignes_incoherentes
from fks
order by lignes_incoherentes desc, child;
```
`lignes_incoherentes = 0` partout : rien à craindre. Sinon, voici le détail d'une table (remplacez `inspections` / `vehicle_id` / `vehicles`) : la ligne, l'agence qu'elle porte,
l'agence de son parent, et la date :

```sql
select t.id, t.created_at, ta.nom as agence_de_la_ligne, pa.nom as agence_du_parent
from public.inspections t
join public.vehicles p on p.id = t.vehicle_id
join public.agencies ta on ta.id = t.agency_id
join public.agencies pa on pa.id = p.agency_id
where t.agency_id is distinct from p.agency_id
order by t.created_at desc;
```
Une ligne portant l'agence A mais rattachée à une voiture, une location ou une inspection de l'agence B est une ligne injectée (ou une erreur de données ancienne) : ne la supprimez pas
avant de l'avoir regardée, puis recoupez avec `docs/SECURITE-TRACES.md` § 1 et 2 pour retrouver l'auteur.
