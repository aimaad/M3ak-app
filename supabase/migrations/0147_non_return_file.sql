-- M3ak — dossier de non-restitution d'une location en retard (billet « en retard », étape 4).
--
-- Règles :
--   * réservé au PROPRIÉTAIRE (qui voit les montants : le dossier contient le contrat, des reçus, des montants) ;
--   * le dossier est un ZIP fabriqué par la fonction serveur « export-non-return-file » : une page de garde + l'historique des relances (PDF, fabriqué par l'app,
--     déposé comme document de la location, kind = 'file_cover'), puis les ORIGINAUX tels quels : contrat signé, avenants, reçus, mises en demeure, photos de départ ;
--   * rien n'est régénéré ni modifié ; chaque fichier est contrôlé par son empreinte SHA-256 (sommaire.csv) ;
--   * l'événement « dossier préparé » n'est écrit dans le journal qu'une fois le ZIP fabriqué ;
--   * correction de la 0144 : la liste des relances de la fiche comprend aussi les mises en demeure et les dossiers (l'échelle « Que faire ? » les coche).

create or replace function public.rental_late_overview(p_rental_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  r public.rentals%rowtype;
  c public.customers%rowtype;
  f record;
  v_see boolean;
  v_status text;
  v_paid numeric;
  v_balance numeric;
  v_deposit numeric;
  v_total numeric;
  v_coverage int;
  v_role text;
begin
  select * into r from public.rentals where id = p_rental_id;
  if not found or not public.can_access_rental(r.id) then raise exception 'rental_not_found'; end if;
  select * into c from public.customers where id = r.customer_id;
  select * into f from public.rental_late_fee(r.id);
  v_see := public.can_see_amounts(r.agency_id);
  v_role := coalesce(public.agency_role_of(r.agency_id)::text, '');
  v_status := public.rental_display_status(r.statut::text, r.date_debut_prevue, r.date_fin_prevue, r.date_depart_reel, public.rental_closure_pending(r.id), now());
  select coalesce(sum(p.montant), 0) into v_paid from public.payments p where p.rental_id = r.id and p.statut::text = 'paye';
  v_paid := greatest(v_paid, coalesce(r.acompte_paye, 0));
  v_balance := greatest(0, coalesce(r.prix_total, 0) - v_paid);
  v_deposit := coalesce((select d.montant_bloque from public.deposits d where d.rental_id = r.id), r.caution_montant, 0);
  v_total := v_balance + coalesce(f.fee, 0);
  v_coverage := case when v_total > 0 then least(100, round(v_deposit * 100 / v_total))::int end;

  return jsonb_build_object(
    'rental_id', r.id, 'numero', r.numero, 'display_status', v_status, 'due_at', r.date_fin_prevue,
    'minutes_late', coalesce(f.minutes, 0), 'days_started', coalesce(f.days_started, 0),
    'mode', f.mode, 'tolerance', f.tolerance,
    -- Sans le droit de voir les montants : deux indications, aucun chiffre.
    'fee_running', coalesce(f.fee, 0) > 0, 'deposit_insufficient', v_total > v_deposit,
    'amounts', case when v_see then jsonb_build_object(
        'fee', f.fee, 'daily', f.daily, 'per_hour', f.per_hour, 'days', coalesce(r.duree_jours, 1), 'rental_total', coalesce(r.prix_total, 0),
        'paid', v_paid, 'balance', v_balance, 'total_due', v_total, 'deposit', v_deposit, 'coverage', v_coverage) end,
    'blocked', coalesce((
      select jsonb_agg(jsonb_build_object('id', x.id, 'numero', x.numero, 'customer_id', x.customer_id, 'customer_name', cu.nom_complet,
                                          'start', x.date_debut_prevue, 'end', x.date_fin_prevue) order by x.date_debut_prevue)
        from public.rentals x join public.customers cu on cu.id = x.customer_id
       where x.vehicle_id = r.vehicle_id and x.id <> r.id and x.statut::text in ('en_attente_confirmation', 'confirmee', 'reservee')
         and x.date_fin_prevue > now() and public.can_access_rental(x.id)), '[]'::jsonb),
    'customer', jsonb_build_object(
      'id', c.id, 'name', c.nom_complet,
      'cin_masked', case when length(coalesce(c.cin_ou_passeport, '')) > 5 then left(c.cin_ou_passeport, 2) || '•••' || right(c.cin_ou_passeport, 3) end,
      'rentals', (select count(*) from public.rentals y where y.customer_id = c.id and y.statut::text <> 'annulee'),
      'previous_late', (select count(*) from public.rentals y where y.customer_id = c.id and y.id <> r.id and y.statut::text = 'terminee'
                         and y.date_retour_reel > y.date_fin_prevue + make_interval(mins => coalesce(f.tolerance, 60))),
      'address', nullif(concat_ws(', ', nullif(btrim(coalesce(c.adresse, '')), ''), nullif(btrim(coalesce(c.ville, '')), '')), ''),
      'blocked', c.blocked_at is not null, 'blocked_at', c.blocked_at),
    'can_block', v_role in ('owner', 'manager'),
    'message', (select jsonb_build_object('fr', s.message_fr, 'ar', s.message_ar) from public.agency_late_settings s where s.agency_id = r.agency_id),
    'events', coalesce((
      select jsonb_agg(jsonb_build_object('action', l.action, 'at', l.created_at, 'first_name', nullif(split_part(btrim(coalesce(l.actor_name, '')), ' ', 1), ''), 'result', l.details ->> 'result') order by l.created_at desc)
        from public.agency_audit_log l
       where l.agency_id = r.agency_id
         and ((l.target_label in (r.numero, r.id::text) and l.action in ('rental_reminder_call', 'rental_call_result', 'rental_late_message', 'rental_late_notice', 'rental_late_file'))
           or (l.action in ('customer_blocked', 'customer_unblocked') and l.details ->> 'customer_id' = c.id::text))), '[]'::jsonb)
  );
end;
$$;
revoke all on function public.rental_late_overview(uuid) from public, anon;
grant execute on function public.rental_late_overview(uuid) to authenticated;

-- ---------------------------------------------------------------- dossiers de non-restitution
create table if not exists public.non_return_files (
  id uuid primary key default gen_random_uuid(),
  agency_id uuid not null references public.agencies (id) on delete cascade,
  rental_id uuid not null references public.rentals (id) on delete cascade,
  numero text not null,
  issued_by uuid references auth.users (id) on delete set null,
  issued_at timestamptz not null default now(),
  unique (rental_id, numero)
);
create index if not exists non_return_files_rental_idx on public.non_return_files (rental_id, issued_at);
alter table public.non_return_files enable row level security;
revoke all on public.non_return_files from anon, authenticated;
drop trigger if exists zzz_agency_match_rental_id on public.non_return_files;
create trigger zzz_agency_match_rental_id before insert or update of agency_id, rental_id on public.non_return_files
  for each row execute function public.enforce_agency_matches_parent('rentals', 'rental_id', 'id');

-- Prépare un dossier : numéro, date du serveur et faits (même contrôle de droits que la mise en demeure). Reprise du même numéro tant que la page de garde n'est pas déposée.
create or replace function public.issue_non_return_file(p_rental_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_r record;
  v_n public.non_return_files%rowtype;
  v_over jsonb;
  v_count int;
begin
  select id, agency_id, numero into v_r from public.rentals where id = p_rental_id;
  if v_r.id is null or auth.uid() is null or not public.can_access_rental(v_r.id) then raise exception 'rental_not_found'; end if;
  if coalesce(public.agency_role_of(v_r.agency_id)::text, '') <> 'owner' or not public.can_see_amounts(v_r.agency_id) then raise exception 'file_not_allowed'; end if;
  v_over := public.rental_late_overview(v_r.id);
  if v_over ->> 'display_status' <> 'en_retard' then raise exception 'rental_not_late'; end if;
  select * into v_n from public.non_return_files n
   where n.rental_id = v_r.id and n.issued_by = auth.uid() and n.issued_at > now() - interval '30 minutes'
     and not exists (select 1 from public.rental_documents d where d.kind = 'file_cover' and d.ref_id = n.id)
   order by n.issued_at desc limit 1;
  if v_n.id is null then
    select count(*) + 1 into v_count from public.non_return_files where rental_id = v_r.id;
    insert into public.non_return_files (agency_id, rental_id, numero, issued_by)
    values (v_r.agency_id, v_r.id, 'DNR-' || coalesce(nullif(v_r.numero, ''), left(v_r.id::text, 8)) || '-' || v_count, auth.uid())
    returning * into v_n;
  end if;
  return jsonb_build_object('file_id', v_n.id, 'numero', v_n.numero, 'issued_at', v_n.issued_at, 'overview', v_over);
end;
$$;
revoke all on function public.issue_non_return_file(uuid) from public, anon;
grant execute on function public.issue_non_return_file(uuid) to authenticated;

-- Documents : nouveau genre « file_cover » (page de garde + historique)
alter table public.rental_documents drop constraint if exists rental_documents_kind_check;
alter table public.rental_documents add constraint rental_documents_kind_check check (kind in ('avenant', 'receipt_payment', 'receipt_deposit', 'notice', 'file_cover'));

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
    when 'file_cover' then exists (select 1 from public.non_return_files where id = p_ref_id and rental_id = p_rental_id and issued_by = auth.uid())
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

-- Liste des fichiers du dossier (même colonnes que contracts_export_list : la fonction serveur réutilise le sommaire et le contrôle des empreintes).
create or replace function public.non_return_file_list(p_rental_id uuid, p_file_id uuid)
returns table(
  kind text, contract_numero text, rental_numero text, customer_name text, plate text,
  depart timestamptz, retour timestamptz, rental_status text, contract_status text,
  file_name text, bucket text, pdf_path text, pdf_sha256 text, missing boolean,
  rental_id uuid, ref_id uuid)
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_r record;
  v_slug text;
begin
  select r.id, r.agency_id, r.numero::text as numero, r.customer_id, r.vehicle_id, r.statut::text as statut,
         coalesce(r.date_depart_reel, r.date_debut_prevue) as depart, r.date_fin_prevue as retour
    into v_r from public.rentals r where r.id = p_rental_id;
  if v_r.id is null or auth.uid() is null or not public.can_access_rental(v_r.id)
     or coalesce(public.agency_role_of(v_r.agency_id)::text, '') <> 'owner' or not public.can_see_amounts(v_r.agency_id) then raise exception 'file_not_allowed'; end if;
  if not exists (select 1 from public.non_return_files n where n.id = p_file_id and n.rental_id = v_r.id) then raise exception 'file_not_found'; end if;
  v_slug := regexp_replace(coalesce(nullif(v_r.numero, ''), v_r.id::text), '[^A-Za-z0-9_.-]', '_', 'g');

  return query
  with ctx as (
    select cu.nom_complet::text as customer, v.immatriculation::text as plate
      from public.rentals r left join public.customers cu on cu.id = r.customer_id left join public.vehicles v on v.id = r.vehicle_id where r.id = v_r.id
  ),
  latest as (
    select c.numero::text as numero from public.contracts c where c.rental_id = v_r.id and c.statut::text <> 'annule' order by c.created_at desc limit 1
  )
  -- 1. page de garde + historique
  select 'file_cover'::text, (select numero from latest), v_r.numero, x.customer, x.plate, v_r.depart, v_r.retour, v_r.statut, null::text,
    '00_page_de_garde_et_historique.pdf'::text, 'rental-documents'::text, d.pdf_path, d.pdf_sha256, d.pdf_path is null, v_r.id, p_file_id
    from ctx x left join public.rental_documents d on d.kind = 'file_cover' and d.ref_id = p_file_id
  union all
  -- 2. contrat signé
  select 'contract', c.numero::text, v_r.numero, x.customer, x.plate, v_r.depart, v_r.retour, v_r.statut, c.statut::text,
    '01_contrat_' || regexp_replace(coalesce(nullif(c.numero::text, ''), c.id::text), '[^A-Za-z0-9_.-]', '_', 'g') || '.pdf',
    'contract-pdfs', coalesce(c.pdf_sealed_path, c.pdf_path), c.pdf_sha256, coalesce(c.pdf_sealed_path, c.pdf_path) is null, v_r.id, c.id
    from ctx x join public.contracts c on c.rental_id = v_r.id and c.statut::text in ('signe', 'en_cours', 'cloture')
  union all
  -- 3. avenants, reçus, mises en demeure (toutes les versions)
  select d.kind, (select numero from latest), v_r.numero, x.customer, x.plate, v_r.depart, v_r.retour, v_r.statut, null::text,
    case d.kind
      when 'avenant' then '02_avenant_v' || d.version || '_' || left(d.ref_id::text, 8) || '.pdf'
      when 'receipt_payment' then '03_recu_paiement_' || left(d.ref_id::text, 8) || '.pdf'
      when 'receipt_deposit' then '03_recu_caution_' || left(d.ref_id::text, 8) || '.pdf'
      else '04_mise_en_demeure_' || regexp_replace(coalesce((select n.numero from public.late_notices n where n.id = d.ref_id), left(d.ref_id::text, 8)), '[^A-Za-z0-9_.-]', '_', 'g') || '_v' || d.version || '.pdf' end,
    'rental-documents', d.pdf_path, d.pdf_sha256, d.pdf_path is null, v_r.id, d.ref_id
    from ctx x join public.rental_documents d on d.rental_id = v_r.id and d.kind in ('avenant', 'receipt_payment', 'receipt_deposit', 'notice')
  union all
  -- 4. photos de l'inspection de départ (24 au plus)
  (select 'photo_depart'::text, (select numero from latest), v_r.numero, x.customer, x.plate, v_r.depart, v_r.retour, v_r.statut, null::text,
    '05_photos_depart/' || lpad(row_number() over (order by p.created_at, p.id)::text, 2, '0') || '_' || p.angle::text || '.jpg',
    'inspection-photos', p.url, null::text, false, v_r.id, p.id
    from ctx x join public.inspections i on i.rental_id = v_r.id and i.type = 'depart'
    join public.inspection_photos p on p.inspection_id = i.id
   limit 24);
end;
$$;
revoke all on function public.non_return_file_list(uuid, uuid) from public, anon;
grant execute on function public.non_return_file_list(uuid, uuid) to authenticated;

-- Une fois le ZIP fabriqué : le dossier est noté dans l'historique de la location (qui, quand).
create or replace function public.log_non_return_file(p_rental_id uuid, p_file_id uuid, p_files integer, p_missing integer)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_r record;
  v_n record;
begin
  select id, agency_id, numero into v_r from public.rentals where id = p_rental_id;
  if v_r.id is null or auth.uid() is null or not public.can_access_rental(v_r.id)
     or coalesce(public.agency_role_of(v_r.agency_id)::text, '') <> 'owner' or not public.can_see_amounts(v_r.agency_id) then raise exception 'file_not_allowed'; end if;
  select * into v_n from public.non_return_files where id = p_file_id and rental_id = v_r.id;
  if v_n.id is null then raise exception 'file_not_found'; end if;
  perform public.audit_event(v_r.agency_id, 'rental_late_file', coalesce(nullif(v_r.numero, ''), v_r.id::text),
    jsonb_build_object('file', v_n.numero, 'files', greatest(0, coalesce(p_files, 0)), 'missing', greatest(0, coalesce(p_missing, 0))));
end;
$$;
revoke all on function public.log_non_return_file(uuid, uuid, integer, integer) from public, anon;
grant execute on function public.log_non_return_file(uuid, uuid, integer, integer) to authenticated;
