-- M3ak — mise en demeure d'un client en retard (billet « en retard », étape 3).
--
-- Règles :
--   * seul le PROPRIÉTAIRE qui a aussi le droit de voir les montants peut préparer une mise en demeure ;
--   * le texte ne contient que des faits tirés des données (dates, montants, références) : le serveur renvoie ces faits, l'app n'invente rien ;
--   * chaque mise en demeure est numérotée, datée à l'heure du serveur, et son PDF est scellé comme le contrat (rental_documents, kind = 'notice') ;
--   * tant que le propriétaire n'a pas cliqué « J'ai fait relire ce modèle » (Réglages), le PDF porte la mention « Modèle à faire valider par l'agence » ;
--   * relire le modèle et émettre une mise en demeure sont écrits dans le journal.

-- ---------------------------------------------------------------- modèle relu ?
alter table public.agency_late_settings add column if not exists notice_reviewed_at timestamptz;
alter table public.agency_late_settings add column if not exists notice_reviewed_by uuid references auth.users (id) on delete set null;

create or replace function public.set_notice_reviewed(p_agency_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null or coalesce(public.agency_role_of(p_agency_id)::text, '') <> 'owner' then raise exception 'notice_not_allowed'; end if;
  insert into public.agency_late_settings (agency_id, notice_reviewed_at, notice_reviewed_by, updated_by, updated_at)
  values (p_agency_id, now(), auth.uid(), auth.uid(), now())
  on conflict (agency_id) do update set notice_reviewed_at = now(), notice_reviewed_by = auth.uid();
  perform public.audit_event(p_agency_id, 'rental_notice_reviewed', p_agency_id::text, null);
end;
$$;
revoke all on function public.set_notice_reviewed(uuid) from public, anon;
grant execute on function public.set_notice_reviewed(uuid) to authenticated;

-- ---------------------------------------------------------------- mises en demeure émises
create table if not exists public.late_notices (
  id uuid primary key default gen_random_uuid(),
  agency_id uuid not null references public.agencies (id) on delete cascade,
  rental_id uuid not null references public.rentals (id) on delete cascade,
  numero text not null,
  reviewed boolean not null default false,
  issued_by uuid references auth.users (id) on delete set null,
  issued_at timestamptz not null default now(),
  unique (rental_id, numero)
);
create index if not exists late_notices_rental_idx on public.late_notices (rental_id, issued_at);
alter table public.late_notices enable row level security;
revoke all on public.late_notices from anon, authenticated;

drop trigger if exists zzz_agency_match_rental_id on public.late_notices;
create trigger zzz_agency_match_rental_id before insert or update of agency_id, rental_id on public.late_notices
  for each row execute function public.enforce_agency_matches_parent('rentals', 'rental_id', 'id');

-- Prépare une mise en demeure : crée (ou reprend, si son PDF n'a pas pu être déposé) le numéro et renvoie les faits.
create or replace function public.issue_late_notice(p_rental_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_r record;
  v_n public.late_notices%rowtype;
  v_reviewed boolean;
  v_over jsonb;
  v_count int;
begin
  select id, agency_id, numero into v_r from public.rentals where id = p_rental_id;
  if v_r.id is null or auth.uid() is null or not public.can_access_rental(v_r.id) then raise exception 'rental_not_found'; end if;
  if coalesce(public.agency_role_of(v_r.agency_id)::text, '') <> 'owner' or not public.can_see_amounts(v_r.agency_id) then raise exception 'notice_not_allowed'; end if;

  select (s.notice_reviewed_at is not null) into v_reviewed from public.agency_late_settings s where s.agency_id = v_r.agency_id;
  v_reviewed := coalesce(v_reviewed, false);
  v_over := public.rental_late_overview(v_r.id);
  if v_over ->> 'display_status' <> 'en_retard' then raise exception 'rental_not_late'; end if;

  -- Reprise : ma dernière mise en demeure, des 30 dernières minutes, dont le PDF n'est pas enregistré.
  select * into v_n from public.late_notices n
   where n.rental_id = v_r.id and n.issued_by = auth.uid() and n.issued_at > now() - interval '30 minutes'
     and not exists (select 1 from public.rental_documents d where d.kind = 'notice' and d.ref_id = n.id)
   order by n.issued_at desc limit 1;
  if v_n.id is not null then
    update public.late_notices set reviewed = v_reviewed where id = v_n.id returning * into v_n;
  else
    select count(*) + 1 into v_count from public.late_notices where rental_id = v_r.id;
    insert into public.late_notices (agency_id, rental_id, numero, reviewed, issued_by)
    values (v_r.agency_id, v_r.id, 'MED-' || coalesce(nullif(v_r.numero, ''), left(v_r.id::text, 8)) || '-' || v_count, v_reviewed, auth.uid())
    returning * into v_n;
    perform public.audit_event(v_r.agency_id, 'rental_late_notice', coalesce(nullif(v_r.numero, ''), v_r.id::text), jsonb_build_object('notice', v_n.numero));
  end if;
  return jsonb_build_object('notice_id', v_n.id, 'numero', v_n.numero, 'issued_at', v_n.issued_at, 'reviewed', v_n.reviewed, 'overview', v_over);
end;
$$;
revoke all on function public.issue_late_notice(uuid) from public, anon;
grant execute on function public.issue_late_notice(uuid) to authenticated;

-- ---------------------------------------------------------------- documents : nouveau genre « notice »
alter table public.rental_documents drop constraint if exists rental_documents_kind_check;
alter table public.rental_documents add constraint rental_documents_kind_check check (kind in ('avenant', 'receipt_payment', 'receipt_deposit', 'notice'));

create or replace function public.register_rental_document(p_rental_id uuid, p_kind text, p_ref_id uuid, p_path text, p_supersede boolean default false)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_agency uuid;
  v_ok boolean;
  v_id uuid;
  v_last record;
  v_av public.avenants%rowtype;
begin
  select agency_id into v_agency from public.rentals where id = p_rental_id;
  if v_agency is null or auth.uid() is null or not public.can_access_rental(p_rental_id) then raise exception 'rental_not_found'; end if;
  if p_path is null or p_path not like v_agency::text || '/' || p_rental_id::text || '/%' then raise exception 'storage_path_invalid'; end if;
  v_ok := case p_kind
    when 'avenant' then exists (select 1 from public.avenants where id = p_ref_id and rental_id = p_rental_id)
    when 'receipt_payment' then exists (select 1 from public.payments where id = p_ref_id and rental_id = p_rental_id)
    when 'receipt_deposit' then exists (select 1 from public.deposits where id = p_ref_id and rental_id = p_rental_id)
    when 'notice' then exists (select 1 from public.late_notices where id = p_ref_id and rental_id = p_rental_id and issued_by = auth.uid())
    else false end;
  if not v_ok then raise exception 'document_ref_invalid'; end if;
  select id, version, created_at into v_last from public.rental_documents where kind = p_kind and ref_id = p_ref_id order by version desc limit 1;
  if p_supersede then
    if p_kind <> 'avenant' then raise exception 'document_ref_invalid'; end if;
    select * into v_av from public.avenants where id = p_ref_id;
    if v_av.statut <> 'signe_au_retour' then raise exception 'avenant_not_signed'; end if;
    if v_last.id is not null and v_last.created_at >= v_av.signed_at then raise exception 'document_already_superseded'; end if;
    insert into public.rental_documents (agency_id, rental_id, kind, ref_id, version, pdf_path, created_by)
    values (v_agency, p_rental_id, p_kind, p_ref_id, coalesce(v_last.version, 0) + 1, p_path, auth.uid()) returning id into v_id;
  elsif v_last.id is not null then
    v_id := v_last.id;
  else
    insert into public.rental_documents (agency_id, rental_id, kind, ref_id, pdf_path, created_by) values (v_agency, p_rental_id, p_kind, p_ref_id, p_path, auth.uid()) returning id into v_id;
  end if;
  return v_id;
end;
$$;
revoke all on function public.register_rental_document(uuid, text, uuid, text, boolean) from public, anon;
grant execute on function public.register_rental_document(uuid, text, uuid, text, boolean) to authenticated;
