-- M3AK — vérification des documents au départ : 
--  1) la CIN / le passeport qui expire AVANT la fin de la location devient BLOQUANT quand l'agence exige la pièce d'identité
--     (avant : simple avertissement ; le permis l'était déjà quand l'agence exige sa validité jusqu'à la fin) ;
--  2) dérogation : un membre de l'agence peut accepter le départ malgré des documents non conformes, avec une RAISON obligatoire.
--     La dérogation est enregistrée (qui, quand, pourquoi), inscrite au journal d'activité, et reste valable tant que les documents ne changent pas
--     (sinon elle devient « périmée » comme une confirmation normale). Une confirmation normale ultérieure la remplace.
--     Si l'agence réserve la confirmation aux responsables, la dérogation l'est aussi.

alter table public.rental_departure_confirmations
  add column if not exists override boolean not null default false,
  add column if not exists override_reason text;
alter table public.rental_departure_confirmations drop constraint if exists rental_departure_confirmations_override_reason_check;
alter table public.rental_departure_confirmations
  add constraint rental_departure_confirmations_override_reason_check
  check (not override or char_length(btrim(coalesce(override_reason, ''))) between 5 and 500);

create or replace function public.rental_departure_check(p_rental_id uuid)
returns jsonb
language plpgsql
stable
set search_path = public
as $$
declare
  r record;
  pol public.agency_departure_policies;
  rec record;
  doc record;
  docs jsonb;
  issues jsonb;
  parties jsonb := '[]'::jsonb;
  blocking int := 0;
  warnings int := 0;
  conf record;
  v_hash text;
  v_confirmed boolean := false;
  v_stale boolean := false;
  v_ok boolean;
  v_override boolean := false;
  v_end date;
begin
  select id, agency_id, customer_id, driver_id, date_fin_prevue into r
  from public.rentals where id = p_rental_id;
  if r.id is null then
    raise exception 'rental_not_found';
  end if;

  pol := public.get_departure_policy(r.agency_id);
  v_end := (r.date_fin_prevue at time zone 'UTC')::date;

  for rec in
    select 1 as ord, 'client'::text as kind, c.id::text as key, c.nom_complet as name,
           (r.driver_id is null) as is_driver, c.id as doc_customer_id, null::uuid as doc_driver_id
    from public.customers c where c.id = r.customer_id
    union all
    select 2, 'conducteur_principal', d.id::text, d.nom_complet, true,
           d.linked_customer_id, case when d.linked_customer_id is null then d.id end
    from public.drivers d where d.id = r.driver_id
    union all
    select 3, 'conducteur_supplementaire', d.id::text, d.nom_complet, true,
           d.linked_customer_id, case when d.linked_customer_id is null then d.id end
    from public.rental_additional_drivers a
    join public.drivers d on d.id = a.driver_id
    where a.rental_id = r.id
    order by 1, 4
  loop
    select coalesce(jsonb_agg(jsonb_build_object(
             'id', cd.id, 'type', cd.doc_type, 'expires_at', cd.expires_at,
             'has_file', cd.file_path is not null, 'updated_at', cd.updated_at
           ) order by cd.created_at, cd.id), '[]'::jsonb)
    into docs
    from public.customer_documents cd
    where cd.deleted_at is null
      and ((rec.doc_customer_id is not null and cd.customer_id = rec.doc_customer_id)
        or (rec.doc_driver_id is not null and cd.driver_id = rec.doc_driver_id));

    issues := '[]'::jsonb;

    -- Permis de conduire de chaque conducteur (le client lui-même s'il conduit).
    if rec.is_driver then
      select cd.id, cd.expires_at, cd.file_path into doc
      from public.customer_documents cd
      where cd.deleted_at is null and cd.doc_type = 'permis'
        and ((rec.doc_customer_id is not null and cd.customer_id = rec.doc_customer_id)
          or (rec.doc_driver_id is not null and cd.driver_id = rec.doc_driver_id))
      order by cd.expires_at desc nulls last, cd.created_at desc
      limit 1;

      if doc.id is null then
        issues := issues || jsonb_build_array(jsonb_build_object(
          'code', 'licence_missing',
          'severity', case when pol.require_driver_licence then 'blocking' else 'warning' end));
      else
        if doc.file_path is null then
          issues := issues || jsonb_build_array(jsonb_build_object('code', 'licence_no_file', 'severity', 'warning'));
        end if;
        if doc.expires_at is null then
          issues := issues || jsonb_build_array(jsonb_build_object('code', 'licence_expiry_unknown', 'severity', 'warning'));
        elsif doc.expires_at < current_date then
          issues := issues || jsonb_build_array(jsonb_build_object(
            'code', 'licence_expired',
            'severity', case when pol.require_driver_licence then 'blocking' else 'warning' end));
        elsif doc.expires_at < v_end then
          issues := issues || jsonb_build_array(jsonb_build_object(
            'code', 'licence_expires_before_end',
            'severity', case when pol.require_licence_valid_until_end then 'blocking' else 'warning' end));
        end if;
      end if;
    end if;

    -- Pièce d'identité (CIN ou passeport) du client contractuel.
    if rec.kind = 'client' then
      select cd.id, cd.expires_at into doc
      from public.customer_documents cd
      where cd.deleted_at is null and cd.doc_type in ('cin', 'passeport')
        and cd.customer_id = rec.doc_customer_id
      order by cd.expires_at desc nulls last, cd.created_at desc
      limit 1;

      if doc.id is null then
        issues := issues || jsonb_build_array(jsonb_build_object(
          'code', 'id_missing',
          'severity', case when pol.require_customer_id_document then 'blocking' else 'warning' end));
      elsif doc.expires_at is not null and doc.expires_at < current_date then
        issues := issues || jsonb_build_array(jsonb_build_object(
          'code', 'id_expired',
          'severity', case when pol.require_customer_id_document then 'blocking' else 'warning' end));
      elsif doc.expires_at is not null and doc.expires_at < v_end then
        issues := issues || jsonb_build_array(jsonb_build_object(
          'code', 'id_expires_before_end',
          'severity', case when pol.require_customer_id_document then 'blocking' else 'warning' end));
      end if;
    end if;

    blocking := blocking + (select count(*) from jsonb_array_elements(issues) i where i ->> 'severity' = 'blocking');
    warnings := warnings + (select count(*) from jsonb_array_elements(issues) i where i ->> 'severity' = 'warning');

    parties := parties || jsonb_build_array(jsonb_build_object(
      'key', rec.key, 'kind', rec.kind, 'name', rec.name, 'is_driver', rec.is_driver,
      'documents', docs, 'issues', issues));
  end loop;

  v_hash := md5(parties::text);

  select * into conf from public.rental_departure_confirmations where rental_id = p_rental_id;
  if conf.rental_id is not null then
    v_confirmed := true;
    v_stale := conf.state_hash is distinct from v_hash;
    -- Dérogation : l'employé a accepté malgré les anomalies. Valable tant que les documents n'ont pas changé depuis.
    v_override := conf.override and not v_stale;
  end if;

  v_ok := (blocking = 0 or v_override)
          and (not pol.require_manual_confirmation or (v_confirmed and not v_stale));

  return jsonb_build_object(
    'rental_id', p_rental_id,
    'policy', jsonb_build_object(
      'block_departure', pol.block_departure,
      'require_customer_id_document', pol.require_customer_id_document,
      'require_driver_licence', pol.require_driver_licence,
      'require_licence_valid_until_end', pol.require_licence_valid_until_end,
      'require_manual_confirmation', pol.require_manual_confirmation,
      'confirmation_role', pol.confirmation_role,
      'max_additional_drivers', pol.max_additional_drivers),
    'parties', parties,
    'blocking_count', blocking,
    'warning_count', warnings,
    'confirmation', jsonb_build_object(
      'confirmed', v_confirmed,
      'stale', v_stale,
      'confirmed_by_name', conf.confirmed_by_name,
      'confirmed_at', conf.confirmed_at),
    'override', case when v_override then jsonb_build_object('reason', conf.override_reason, 'by_name', conf.confirmed_by_name, 'at', conf.confirmed_at) else null end,
    'state_hash', v_hash,
    'enforced', pol.block_departure,
    'ok', v_ok,
    'can_depart', (not pol.block_departure) or v_ok
  );
end;
$$;

revoke all on function public.rental_departure_check(uuid) from public, anon;
grant execute on function public.rental_departure_check(uuid) to authenticated;

create or replace function public.confirm_rental_departure_check(p_rental_id uuid)
returns jsonb
language plpgsql
set search_path = public
as $$
declare
  r record;
  pol public.agency_departure_policies;
  v_role public.agency_role;
  v_check jsonb;
begin
  select id, agency_id, statut into r from public.rentals where id = p_rental_id;
  if r.id is null then
    raise exception 'rental_not_found';
  end if;
  if r.statut not in ('confirmee', 'reservee') then
    raise exception 'rental_not_ready_for_departure';
  end if;

  pol := public.get_departure_policy(r.agency_id);
  v_role := public.agency_role_of(r.agency_id);
  if v_role is null then
    raise exception 'not_allowed';
  end if;
  if pol.confirmation_role = 'manager' and v_role not in ('owner', 'manager') then
    raise exception 'confirmation_requires_manager';
  end if;

  v_check := public.rental_departure_check(p_rental_id);
  if (v_check ->> 'blocking_count')::int > 0 then
    raise exception 'departure_requirements_not_met';
  end if;

  insert into public.rental_departure_confirmations
    (rental_id, agency_id, confirmed_by, confirmed_by_name, confirmed_at, state_hash, snapshot, override, override_reason)
  values
    (p_rental_id, r.agency_id, auth.uid(), public.member_display_name(r.agency_id, auth.uid()),
     now(), v_check ->> 'state_hash', v_check, false, null)
  on conflict (rental_id) do update
    set confirmed_by = excluded.confirmed_by,
        confirmed_by_name = excluded.confirmed_by_name,
        confirmed_at = excluded.confirmed_at,
        state_hash = excluded.state_hash,
        snapshot = excluded.snapshot,
        override = false,
        override_reason = null;

  return public.rental_departure_check(p_rental_id);
end;
$$;

revoke all on function public.confirm_rental_departure_check(uuid) from public, anon;
grant execute on function public.confirm_rental_departure_check(uuid) to authenticated;

create or replace function public.override_rental_departure_check(p_rental_id uuid, p_reason text)
returns jsonb
language plpgsql
set search_path = public
as $$
declare
  r record;
  pol public.agency_departure_policies;
  v_role public.agency_role;
  v_check jsonb;
  v_reason text := btrim(coalesce(p_reason, ''));
begin
  select id, agency_id, statut into r from public.rentals where id = p_rental_id;
  if r.id is null then
    raise exception 'rental_not_found';
  end if;
  if r.statut not in ('confirmee', 'reservee') then
    raise exception 'rental_not_ready_for_departure';
  end if;

  pol := public.get_departure_policy(r.agency_id);
  v_role := public.agency_role_of(r.agency_id);
  if v_role is null then
    raise exception 'not_allowed';
  end if;
  if pol.confirmation_role = 'manager' and v_role not in ('owner', 'manager') then
    raise exception 'confirmation_requires_manager';
  end if;
  if char_length(v_reason) < 5 then
    raise exception 'override_reason_required';
  end if;
  if char_length(v_reason) > 500 then
    v_reason := left(v_reason, 500);
  end if;

  v_check := public.rental_departure_check(p_rental_id);

  insert into public.rental_departure_confirmations
    (rental_id, agency_id, confirmed_by, confirmed_by_name, confirmed_at, state_hash, snapshot, override, override_reason)
  values
    (p_rental_id, r.agency_id, auth.uid(), public.member_display_name(r.agency_id, auth.uid()),
     now(), v_check ->> 'state_hash', v_check, true, v_reason)
  on conflict (rental_id) do update
    set confirmed_by = excluded.confirmed_by,
        confirmed_by_name = excluded.confirmed_by_name,
        confirmed_at = excluded.confirmed_at,
        state_hash = excluded.state_hash,
        snapshot = excluded.snapshot,
        override = true,
        override_reason = excluded.override_reason;

  return public.rental_departure_check(p_rental_id);
end;
$$;

revoke all on function public.override_rental_departure_check(uuid, text) from public, anon;
grant execute on function public.override_rental_departure_check(uuid, text) to authenticated;

-- Journal d'activité : une dérogation est tracée comme telle (le texte de la raison reste dans la confirmation, il n'est pas copié au journal).
create or replace function public.audit_departure_confirmations()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  rental_number text;
begin
  select numero into rental_number from public.rentals where id = NEW.rental_id;
  perform public.audit_event(NEW.agency_id, case when NEW.override then 'departure_check_override' else 'departure_check_confirmed' end, rental_number, null);
  return NEW;
end;
$$;

-- Une confirmation (ou dérogation) faite par une personne peut être refaite par une autre de la même agence quand les documents ont changé :
-- avant, seule la personne d'origine pouvait mettre à jour la ligne (la reconfirmation par un collègue échouait). La nouvelle ligne est toujours signée par celui qui agit.
drop policy if exists "rental_departure_confirmations_update" on public.rental_departure_confirmations;
create policy "rental_departure_confirmations_update" on public.rental_departure_confirmations
  for update using (public.can_access_rental(rental_id))
  with check (public.can_access_rental(rental_id) and confirmed_by = auth.uid());
