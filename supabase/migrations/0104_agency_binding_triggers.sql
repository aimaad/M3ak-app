-- M3ak — une ligne ne peut plus être rattachée à une agence AUTRE que celle de son parent (voiture, location, inspection, client, filiale…).
--
-- Trouvé par l'audit des règles d'accès : pour plusieurs tables (inspections, entretiens, paiements, contrats, cautions, factures, photos, dommages, échéances…),
-- la règle d'ajout ne vérifiait que le PARENT (« cette voiture est à moi »), pas l'agence écrite dans la ligne. Un utilisateur de l'agence B pouvait donc
-- créer, avec SA voiture, une inspection ou un entretien portant l'identifiant de l'agence A : la ligne apparaissait ensuite dans les listes de A
-- (injection de fausses données). Les locations étaient déjà protégées par des déclencheurs ; cette migration généralise la protection.
--
-- Règle : pour chaque clé étrangère d'une table qui a `agency_id` vers une table qui a aussi `agency_id`, la ligne et son parent doivent être de la même agence.
-- Le contrôle s'applique à l'AJOUT et aux modifications de agency_id ou de la clé ; les lignes déjà présentes ne sont pas touchées.

create or replace function public.enforce_agency_matches_parent()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_fk uuid;
  v_parent uuid;
begin
  v_fk := (to_jsonb(NEW) ->> TG_ARGV[1])::uuid;
  if v_fk is null or (to_jsonb(NEW) ->> 'agency_id') is null then return NEW; end if;
  execute format('select agency_id from public.%I where %I = $1', TG_ARGV[0], TG_ARGV[2]) into v_parent using v_fk;
  if v_parent is distinct from (to_jsonb(NEW) ->> 'agency_id')::uuid then
    raise exception 'agency_mismatch: %', TG_ARGV[1];
  end if;
  return NEW;
end;
$$;
revoke all on function public.enforce_agency_matches_parent() from public, anon, authenticated;

do $$
declare
  k record;
begin
  for k in
    select c.conrelid::regclass::text as child, (select relname from pg_class where oid = c.conrelid) as child_name, a.attname as fk_col,
           (select relname from pg_class where oid = c.confrelid) as parent_name, pa.attname as parent_col
      from pg_constraint c
      join pg_attribute a on a.attrelid = c.conrelid and a.attnum = c.conkey[1]
      join pg_attribute pa on pa.attrelid = c.confrelid and pa.attnum = c.confkey[1]
     where c.contype = 'f' and array_length(c.conkey, 1) = 1
       and (select nspname from pg_namespace n join pg_class r on r.relnamespace = n.oid where r.oid = c.conrelid) = 'public'
       and (select nspname from pg_namespace n join pg_class r on r.relnamespace = n.oid where r.oid = c.confrelid) = 'public'
       and exists (select 1 from pg_attribute x where x.attrelid = c.conrelid and x.attname = 'agency_id' and not x.attisdropped)
       and exists (select 1 from pg_attribute x where x.attrelid = c.confrelid and x.attname = 'agency_id' and not x.attisdropped)
       and a.attname <> 'agency_id'
  loop
    execute format('drop trigger if exists %I on public.%I', 'zzz_agency_match_' || k.fk_col, k.child_name);
    execute format('create trigger %I before insert or update of agency_id, %I on public.%I for each row execute function public.enforce_agency_matches_parent(%L, %L, %L)',
                   'zzz_agency_match_' || k.fk_col, k.fk_col, k.child_name, k.parent_name, k.fk_col, k.parent_col);
  end loop;
end $$;
