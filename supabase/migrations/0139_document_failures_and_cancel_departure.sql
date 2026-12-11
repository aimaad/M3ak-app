-- M3ak — (1) documents PDF qui n'ont pas pu être fabriqués : carte « Document à refaire » pour le responsable ;
--       (2) « Annuler le départ (erreur) » : une location partie par erreur, réservée au propriétaire.

-- ------------------------------------------------------------ documents à refaire
-- L'application réessaie 3 fois toute seule ; si tout échoue, elle le signale ici. Le responsable voit la carte dans Priorités.
create table if not exists public.document_failures (
  id uuid primary key default gen_random_uuid(),
  agency_id uuid not null references public.agencies (id) on delete cascade,
  rental_id uuid not null references public.rentals (id) on delete cascade,
  kind text not null check (kind in ('contract', 'avenant', 'receipt_payment', 'receipt_deposit')),
  ref_id uuid not null,
  attempts int not null default 3,
  last_error text,
  created_by uuid references auth.users (id),
  created_at timestamptz not null default now(),
  unique (kind, ref_id)
);
create index if not exists document_failures_agency_idx on public.document_failures (agency_id, created_at);
alter table public.document_failures enable row level security;
drop policy if exists "document_failures_select_managers" on public.document_failures;
create policy "document_failures_select_managers" on public.document_failures for select using (public.is_agency_manager(agency_id) and public.can_access_rental(rental_id));
revoke all on public.document_failures from public, anon, authenticated;
grant select on public.document_failures to authenticated;
drop trigger if exists zzz_agency_match_rental_id on public.document_failures;
create trigger zzz_agency_match_rental_id before insert or update of agency_id, rental_id on public.document_failures
  for each row execute function public.enforce_agency_matches_parent('rentals', 'rental_id', 'id');

create or replace function public.report_document_failure(p_rental_id uuid, p_kind text, p_ref_id uuid, p_error text default null)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_agency uuid;
begin
  select agency_id into v_agency from public.rentals where id = p_rental_id;
  if v_agency is null or auth.uid() is null or not public.can_access_rental(p_rental_id) then raise exception 'rental_not_found'; end if;
  if p_kind not in ('contract', 'avenant', 'receipt_payment', 'receipt_deposit') then raise exception 'document_ref_invalid'; end if;
  insert into public.document_failures (agency_id, rental_id, kind, ref_id, last_error, created_by)
  values (v_agency, p_rental_id, p_kind, p_ref_id, left(p_error, 300), auth.uid())
  on conflict (kind, ref_id) do update set last_error = excluded.last_error, created_at = now(), created_by = excluded.created_by;
end;
$$;
revoke all on function public.report_document_failure(uuid, text, uuid, text) from public, anon;
grant execute on function public.report_document_failure(uuid, text, uuid, text) to authenticated;

create or replace function public.resolve_document_failure(p_kind text, p_ref_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then raise exception 'forbidden'; end if;
  delete from public.document_failures f where f.kind = p_kind and f.ref_id = p_ref_id and public.is_agency_member(f.agency_id) and public.can_access_rental(f.rental_id);
end;
$$;
revoke all on function public.resolve_document_failure(text, uuid) from public, anon;
grant execute on function public.resolve_document_failure(text, uuid) to authenticated;

-- Dès qu'un document est enregistré, l'échec correspondant disparaît.
create or replace function public.rental_documents_clear_failure()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  delete from public.document_failures where kind = NEW.kind and ref_id = NEW.ref_id;
  return NEW;
end;
$$;
revoke all on function public.rental_documents_clear_failure() from public, anon, authenticated;
drop trigger if exists trg_rental_documents_clear_failure on public.rental_documents;
create trigger trg_rental_documents_clear_failure after insert on public.rental_documents for each row execute function public.rental_documents_clear_failure();

-- ------------------------------------------------------------ annuler le départ (erreur)
create table if not exists public.rental_departure_cancellations (
  rental_id uuid primary key references public.rentals (id) on delete cascade,
  agency_id uuid not null references public.agencies (id) on delete cascade,
  motif text not null check (length(btrim(motif)) >= 3),
  cancelled_by uuid references auth.users (id),
  cancelled_at timestamptz not null default now()
);
alter table public.rental_departure_cancellations enable row level security;
drop policy if exists "departure_cancellations_select_members" on public.rental_departure_cancellations;
create policy "departure_cancellations_select_members" on public.rental_departure_cancellations for select using (public.is_agency_member(agency_id) and public.can_access_rental(rental_id));
revoke all on public.rental_departure_cancellations from public, anon, authenticated;
grant select on public.rental_departure_cancellations to authenticated;
drop trigger if exists zzz_agency_match_rental_id on public.rental_departure_cancellations;
create trigger zzz_agency_match_rental_id before insert or update of agency_id, rental_id on public.rental_departure_cancellations
  for each row execute function public.enforce_agency_matches_parent('rentals', 'rental_id', 'id');

-- Une location en cours ne peut passer qu'à « terminée », sauf par la fonction ci-dessous.
create or replace function public.validate_rental_status_transition()
returns trigger
language plpgsql
as $$
begin
  if OLD.statut = NEW.statut then
    return NEW;
  end if;

  if OLD.statut in ('terminee', 'annulee') then
    raise exception 'rental_status_terminal: % -> %', OLD.statut, NEW.statut;
  end if;

  if OLD.statut in ('confirmee', 'reservee') and NEW.statut not in ('en_cours', 'annulee') then
    raise exception 'rental_status_invalid_transition: % -> %', OLD.statut, NEW.statut;
  end if;

  if OLD.statut = 'en_attente_confirmation' and NEW.statut not in ('confirmee', 'annulee') then
    raise exception 'rental_status_invalid_transition: % -> %', OLD.statut, NEW.statut;
  end if;

  if OLD.statut = 'en_cours' and NEW.statut <> 'terminee'
     and not (NEW.statut = 'annulee' and coalesce(current_setting('m3ak.cancel_departure', true), '') = '1') then
    raise exception 'rental_status_invalid_transition: % -> %', OLD.statut, NEW.statut;
  end if;

  return NEW;
end;
$$;

create or replace function public.cancel_departure_error(p_rental_id uuid, p_motif text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_r public.rentals%rowtype;
begin
  select * into v_r from public.rentals where id = p_rental_id for update;
  if not found or auth.uid() is null or not public.can_access_rental(p_rental_id) then raise exception 'rental_not_found'; end if;
  if public.agency_role_of(v_r.agency_id) is distinct from 'owner' then raise exception 'owner_only'; end if;
  if v_r.statut::text <> 'en_cours' then raise exception 'rental_not_in_progress'; end if;
  if length(btrim(coalesce(p_motif, ''))) < 3 then raise exception 'motif_required'; end if;
  if exists (select 1 from public.payments where rental_id = p_rental_id) then raise exception 'departure_cancel_has_payment'; end if;
  if exists (select 1 from public.inspections where rental_id = p_rental_id and type::text = 'retour') then raise exception 'departure_cancel_has_return_inspection'; end if;

  -- Rien n'est supprimé : la location passe en « annulée », la voiture redevient disponible, le motif et l'auteur sont gardés.
  perform set_config('m3ak.cancel_departure', '1', true);
  update public.rentals set statut = 'annulee' where id = p_rental_id;
  perform set_config('m3ak.cancel_departure', '0', true);
  update public.vehicles set statut = 'disponible' where id = v_r.vehicle_id and statut::text = 'en_location'
    and not exists (select 1 from public.rentals o where o.vehicle_id = v_r.vehicle_id and o.id <> p_rental_id and o.statut::text = 'en_cours');
  insert into public.rental_departure_cancellations (rental_id, agency_id, motif, cancelled_by) values (p_rental_id, v_r.agency_id, btrim(p_motif), auth.uid());
  perform public.audit_event(v_r.agency_id, 'rental_departure_cancelled', p_rental_id::text, jsonb_build_object('motif', btrim(p_motif), 'depart_reel', v_r.date_depart_reel));
end;
$$;
revoke all on function public.cancel_departure_error(uuid, text) from public, anon;
grant execute on function public.cancel_departure_error(uuid, text) to authenticated;

-- Le journal d'une location donne aussi cet événement.
create or replace function public.rental_history_authors(p_rental_id uuid)
returns table (action text, at timestamptz, first_name text)
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_agency uuid;
  v_numero text;
begin
  select agency_id, numero into v_agency, v_numero from public.rentals where id = p_rental_id;
  if v_agency is null or not public.is_agency_member(v_agency) then
    return;
  end if;
  return query
    select l.action, l.created_at,
           nullif(split_part(btrim(coalesce(l.actor_name, '')), ' ', 1), '')
      from public.agency_audit_log l
     where l.agency_id = v_agency
       and l.target_label in (v_numero, p_rental_id::text)
       and l.action in ('rental_created', 'contract_signed', 'rental_started', 'payment_recorded', 'rental_returned',
                        'rental_completed', 'rental_cancelled', 'rental_start_advanced', 'rental_price_changed', 'rental_departure_cancelled')
     order by l.created_at;
end;
$$;
